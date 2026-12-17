# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "unitycatalog-knowledge @ git+https://github.com/unitycatalog/unitycatalog.git@6443f5a9c6afbedef025c00716ca90c40af55003#subdirectory=ai/knowledge",
# ]
#
# [tool.docs-factory]
# compose = "../../../../../envs/uc-ontology/compose.yaml"
# services = ["unitycatalog"]
# ///
"""How Unity Ontology's two layers behave: synced snippets, curated pages,
keyword search, and the drafts an agent can write.

Start the docs' ontology preview stack from `uc-docs-env/uc-ontology`:

    docker compose up -d --wait

Then run this script:

    uv run ontology_layers.py

It works in its own domain, `explained`, and its own source, and removes both
when it finishes.
"""

# ruff: noqa: E402
# The regions import what they use, after the hidden setup above them.

import json
import os
import uuid

import httpx
from unitycatalog.knowledge.client import KnowledgeApiError, KnowledgeClient

UC_URL = os.environ.get(
    "UNITY_CATALOG_URL", "http://localhost:8080/api/2.1/unity-catalog"
)
SERVER = UC_URL.removesuffix("/api/2.1/unity-catalog")
DOMAIN = "explained"


def mcp(tool: str, arguments: dict) -> dict:
    """Call one ontology MCP tool and return its parsed result."""
    reply = httpx.post(
        f"{UC_URL}/mcp/ontology",
        json={
            "jsonrpc": "2.0",
            "id": str(uuid.uuid4()),
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        },
        timeout=30,
    ).json()["result"]
    text = reply["content"][0]["text"]
    if reply.get("isError"):
        return {"is_error": True, "text": text}
    return {"is_error": False, **json.loads(text)}


def sync(
    client: KnowledgeClient, source: str, items: list[dict], *, force: bool = False
) -> dict:
    """One sync run: start, merge every item, finish."""
    run = client.start_run(source)
    if items:
        client.merge(source, run["run_id"], items)
    return client.finish_run(source, run["run_id"], force=force)


def snippet(key: str, title: str, body: str) -> dict:
    return {"external_id": key, "snippet": {"display_name": title, "body": body}}


def main() -> None:
    # --8<-- [start:client]
    from unitycatalog.knowledge.client import KnowledgeClient

    client = KnowledgeClient(SERVER)
    domain = client.create_domain(
        DOMAIN, tag_key="explained", subtitle="Kitchen operations"
    )
    # --8<-- [end:client]
    source = client.create_source("Explained wiki")["name"]
    try:
        # --8<-- [start:sync]
        run = client.start_run(source)
        client.merge(
            source,
            run["run_id"],
            [
                {
                    "external_id": "metrics/on-time-delivery.md",
                    "snippet": {
                        "display_name": "On-time delivery",
                        "body": "A delivery is on time when the driver hands it over within "
                        "30 minutes of the promised time. Cancelled orders are excluded.",
                        "synonyms": ["OTD"],
                    },
                },
            ],
        )
        client.finish_run(source, run["run_id"])
        # --8<-- [end:sync]

        snippets = [s for s in client.list_snippets() if s["source"] == source]
        assert len(snippets) == 1, snippets
        # A snippet is written only by a sync: the API has no create endpoint for one.
        status = httpx.post(
            f"{UC_URL}/knowledge/snippets", json={"display_name": "x"}
        ).status_code
        assert status in (404, 405), status

        # The same content again changes nothing; leaving an item out removes its snippet.
        items = [
            snippet(
                "metrics/on-time-delivery.md", "On-time delivery", snippets[0]["body"]
            )
        ]
        items[0]["snippet"]["synonyms"] = ["OTD"]
        again = sync(client, source, items)
        assert again["unchanged_count"] == 1, again
        dropped = sync(client, source, [])
        assert dropped["dropped_count"] == 1, dropped
        assert not [s for s in client.list_snippets() if s["source"] == source]

        # The fail-safe: a run that would drop more than 10 records and more than
        # 75% of the source's output is refused, unless it is forced.
        twelve = [
            snippet(f"wiki/{n}.md", f"Kitchen rule {n}", f"Rule {n} applies.")
            for n in range(12)
        ]
        assert sync(client, source, twelve)["created_count"] == 12
        refused = None
        try:
            sync(client, source, twelve[:1])
        except KnowledgeApiError as error:
            refused = str(error)
        assert refused and "Finishing would drop 11 of 12 records" in refused, refused
        forced = sync(client, source, twelve[:1], force=True)
        assert forced["dropped_count"] == 11, forced
        sync(client, source, items)

        # --8<-- [start:page]
        page = client.create_page(
            domain["name"],
            "Late delivery",
            description="A delivery handed over more than 30 minutes after the promised time.",
            synonyms=["late order"],
            body="The complement of on-time delivery, over the same orders.",
        )
        # --8<-- [end:page]
        assert page["state"] == "DRAFT", page
        published = client.update_page(page["name"], {"state": "PUBLISHED"})
        assert published["state"] == "PUBLISHED", published

        # --8<-- [start:search]
        hits = mcp("ontology_search", {"search_query": "delivery", "max_results": 5})
        print([(hit["kind"], hit["title"]) for hit in hits["results"]])
        # --8<-- [end:search]
        kinds = {hit["title"]: hit["kind"] for hit in hits["results"]}
        assert kinds.get("On-time delivery") == "snippet", kinds
        assert kinds.get("Late delivery") == "page", kinds
        # Every keyword must match, in any field: a term found nowhere empties the result.
        assert (
            mcp("ontology_search", {"search_query": "delivery refund"})["results"] == []
        )
        # A title or synonym match outranks a match in the body.
        ranked = [
            hit["title"]
            for hit in mcp("ontology_search", {"search_query": "OTD"})["results"]
        ]
        assert ranked[0] == "On-time delivery", ranked

        # An agent's page is a draft: the tool has no way to publish.
        drafted = mcp(
            "ontology_create_page",
            {
                "title": "Driver reassignment",
                "content": "A delivery moved to another driver after pickup.",
                "domain": domain["name"],
                "request_id": str(uuid.uuid4()),
            },
        )
        assert not drafted["is_error"], drafted
        names = [
            p for p in client.list_pages() if p["display_name"] == "Driver reassignment"
        ]
        assert names and names[0]["state"] == "DRAFT", names

        # The export writes the domain's pages as Turtle.
        turtle = client.export_turtle()
        assert "Late delivery" in turtle and "skos:" in turtle
    finally:
        for page in list(client.list_pages()):
            if page.get("domain") == domain["name"]:
                client.delete_page(page["name"])
        client.delete_source(source)
        client.delete_domain(DOMAIN, force=True)


if __name__ == "__main__":
    main()
