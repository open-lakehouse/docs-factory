# /// script
# requires-python = ">=3.11"
# dependencies = ["unitycatalog-client==0.8.0", "httpx>=0.27"]
#
# [tool.docs-factory]
# compose = "../../../../../envs/unitycatalog/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# ///
"""Register a user, then transfer ownership of every kind of securable to them.

Start the docs' local server from `uc-docs-env/unitycatalog`:

    docker compose up -d --wait

Then run this script:

    uv run ownership.py
"""

import asyncio
import os

import httpx

# --8<-- [start:connect]
from unitycatalog.client import (
    ApiClient,
    CatalogsApi,
    Configuration,
    CredentialsApi,
    ExternalLocationsApi,
    FunctionsApi,
    RegisteredModelsApi,
    SchemasApi,
    TablesApi,
    UpdateCatalog,
    UpdateCredentialRequest,
    UpdateExternalLocation,
    UpdateFunction,
    UpdateRegisteredModel,
    UpdateSchema,
    UpdateTable,
    UpdateVolumeRequestContent,
    VolumesApi,
)
from unitycatalog.client.exceptions import NotFoundException

SERVER = "http://localhost:8080"
config = Configuration(host=f"{SERVER}/api/2.1/unity-catalog")
# --8<-- [end:connect]

NEW_OWNER = "alice@example.com"


async def main() -> None:
    _reset()
    _create_objects()

    # --8<-- [start:register-user]
    users = f"{SERVER}/api/1.0/unity-control/scim2/Users"
    response = httpx.post(
        users,
        json={
            "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
            "userName": "alice@example.com",
            "displayName": "Alice",
            "emails": [{"value": "alice@example.com", "primary": True}],
        },
    )
    print(response.status_code)  # 201, or 409 if the email is already registered

    for user in httpx.get(users).json()["Resources"]:
        print(user["userName"], user["active"])
    # --8<-- [end:register-user]
    # A user can't be removed for good (delete deactivates), so a rerun gets 409.
    assert response.status_code in (201, 409), response.text
    if response.status_code == 409:
        _reactivate(users)
    _check_delete_deactivates(users)

    async with ApiClient(config) as api:
        catalogs = CatalogsApi(api)

        # --8<-- [start:transfer-catalog]
        catalog = await catalogs.update_catalog(
            name="finance", update_catalog=UpdateCatalog(owner="alice@example.com")
        )
        print(catalog.owner)  # alice@example.com
        # --8<-- [end:transfer-catalog]
        assert catalog.owner == NEW_OWNER, catalog.owner
        assert (await catalogs.get_catalog(name="finance")).owner == NEW_OWNER
        # The page states ownership doesn't cascade to the catalog's contents.
        schema = await SchemasApi(api).get_schema(full_name="finance.ledger")
        assert schema.owner != NEW_OWNER, schema.owner

        # --8<-- [start:transfer-children]
        new_owner = "alice@example.com"
        await SchemasApi(api).update_schema(
            full_name="finance.ledger", update_schema=UpdateSchema(owner=new_owner)
        )
        await TablesApi(api).update_table(
            full_name="finance.ledger.open_invoices",
            update_table=UpdateTable(owner=new_owner),
        )
        await VolumesApi(api).update_volume(
            name="finance.ledger.statements",
            update_volume_request_content=UpdateVolumeRequestContent(owner=new_owner),
        )
        await FunctionsApi(api).update_function(
            name="finance.ledger.net_amount",
            update_function=UpdateFunction(owner=new_owner),
        )
        await RegisteredModelsApi(api).update_registered_model(
            full_name="finance.ledger.forecast",
            update_registered_model=UpdateRegisteredModel(owner=new_owner),
        )
        # --8<-- [end:transfer-children]
        await _check_children(api)

        # --8<-- [start:transfer-storage]
        await CredentialsApi(api).update_credential(
            name="finance_role",
            update_credential_request=UpdateCredentialRequest(
                owner="alice@example.com"
            ),
        )
        await ExternalLocationsApi(api).update_external_location(
            name="finance_bucket",
            update_external_location=UpdateExternalLocation(owner="alice@example.com"),
        )
        # --8<-- [end:transfer-storage]
        assert (
            await CredentialsApi(api).get_credential(name="finance_role")
        ).owner == NEW_OWNER
        location = await ExternalLocationsApi(api).get_external_location(
            name="finance_bucket"
        )
        assert location.owner == NEW_OWNER, location.owner

        # --8<-- [start:unknown-user]
        try:
            await catalogs.update_catalog(
                name="finance", update_catalog=UpdateCatalog(owner="bob@example.com")
            )
        except NotFoundException as exc:
            print(f"HTTP {exc.status}: {exc.body}")  # User not found: bob@example.com
        # --8<-- [end:unknown-user]
        else:
            raise AssertionError("a transfer to an unregistered user succeeded")
        assert (await catalogs.get_catalog(name="finance")).owner == NEW_OWNER

    _check_table_patch_takes_only_owner()
    _check_owner_with_other_fields()
    _check_blank_owner_rejected()
    _reset()


async def _check_children(api: ApiClient) -> None:
    """Every securable the page transfers now names the new owner."""
    owners = {
        "schema": (await SchemasApi(api).get_schema(full_name="finance.ledger")).owner,
        "table": (
            await TablesApi(api).get_table(full_name="finance.ledger.open_invoices")
        ).owner,
        "volume": (
            await VolumesApi(api).get_volume(name="finance.ledger.statements")
        ).owner,
        "function": (
            await FunctionsApi(api).get_function(name="finance.ledger.net_amount")
        ).owner,
        "model": (
            await RegisteredModelsApi(api).get_registered_model(
                full_name="finance.ledger.forecast"
            )
        ).owner,
    }
    assert set(owners.values()) == {NEW_OWNER}, owners


def _reactivate(users: str) -> None:
    for user in httpx.get(users).json()["Resources"]:
        if user["userName"] == NEW_OWNER and not user["active"]:
            r = httpx.put(f"{users}/{user['id']}", json={**user, "active": True})
            assert r.status_code == 200, r.text


def _check_delete_deactivates(users: str) -> None:
    """The page states that deleting a user keeps the record, deactivated."""
    email = "carol@example.com"
    body = {
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
        "userName": email,
        "emails": [{"value": email, "primary": True}],
    }
    # The page states a registration fails with HTTP 500 without displayName or
    # without a primary email.
    dave = "dave@example.com"
    for broken in (
        {**body, "userName": dave, "emails": [{"value": dave, "primary": True}]},
        {**body, "userName": dave, "displayName": "Dave", "emails": [{"value": dave}]},
    ):
        r = httpx.post(users, json=broken)
        assert r.status_code == 500, r.text
    httpx.post(users, json={**body, "displayName": "Carol"})
    (carol,) = [
        u for u in httpx.get(users).json()["Resources"] if u["userName"] == email
    ]
    assert httpx.delete(f"{users}/{carol['id']}").status_code == 200
    (carol,) = [
        u for u in httpx.get(users).json()["Resources"] if u["userName"] == email
    ]
    assert carol["active"] is False, carol


def _check_table_patch_takes_only_owner() -> None:
    """The page states table PATCH changes only the owner: other fields are dropped."""
    url = f"{config.host}/tables/finance.ledger.open_invoices"
    before = httpx.get(url).json()["comment"]
    r = httpx.patch(url, json={"owner": NEW_OWNER, "comment": "changed"})
    assert r.status_code == 200, r.text
    assert httpx.get(url).json()["comment"] == before
    r = httpx.patch(url, json={"comment": "changed"})
    assert r.status_code == 400 and "New owner must be specified." in r.text, r.text


def _check_owner_with_other_fields() -> None:
    """The page states catalog updates can carry owner with other changes."""
    r = httpx.patch(
        f"{config.host}/catalogs/finance",
        json={"owner": NEW_OWNER, "comment": "Ledgers"},
    )
    assert r.status_code == 200 and r.json()["comment"] == "Ledgers", r.text


def _check_blank_owner_rejected() -> None:
    r = httpx.patch(f"{config.host}/catalogs/finance", json={"owner": ""})
    assert r.status_code == 400 and "INVALID_ARGUMENT" in r.text, r.text


def _create_objects() -> None:
    """The objects the page transfers; their creation isn't the page's task."""
    base = config.host

    def post(path: str, body: dict) -> None:
        r = httpx.post(f"{base}/{path}", json=body)
        assert r.status_code == 200, (path, r.text)

    post("catalogs", {"name": "finance", "storage_root": "file:///tmp/uc/finance"})
    post("schemas", {"name": "ledger", "catalog_name": "finance"})
    post(
        "tables",
        {
            "name": "open_invoices",
            "catalog_name": "finance",
            "schema_name": "ledger",
            "table_type": "VIEW",
            "view_definition": "SELECT 1 AS invoice_id",
            "comment": "Invoices not yet paid",
            "columns": [
                {
                    "name": "invoice_id",
                    "type_name": "INT",
                    "type_text": "int",
                    "type_json": '{"name":"invoice_id","type":"integer","nullable":true,"metadata":{}}',
                    "position": 0,
                    "nullable": True,
                }
            ],
        },
    )
    post(
        "volumes",
        {
            "catalog_name": "finance",
            "schema_name": "ledger",
            "name": "statements",
            "volume_type": "MANAGED",
        },
    )
    post(
        "functions",
        {
            "function_info": {
                "name": "net_amount",
                "catalog_name": "finance",
                "schema_name": "ledger",
                "input_params": {"parameters": []},
                "data_type": "INT",
                "full_data_type": "INT",
                "routine_body": "EXTERNAL",
                "routine_definition": "return 1",
                "external_language": "python",
                "parameter_style": "S",
                "is_deterministic": True,
                "sql_data_access": "NO_SQL",
                "is_null_call": False,
                "security_type": "DEFINER",
                "specific_name": "net_amount",
            }
        },
    )
    post(
        "models",
        {"name": "forecast", "catalog_name": "finance", "schema_name": "ledger"},
    )
    post(
        "credentials",
        {
            "name": "finance_role",
            "purpose": "STORAGE",
            "aws_iam_role": {"role_arn": "arn:aws:iam::123456789012:role/finance"},
        },
    )
    post(
        "external-locations",
        {
            "name": "finance_bucket",
            "url": "s3://finance-bucket/data",
            "credential_name": "finance_role",
        },
    )


def _reset() -> None:
    base = config.host
    httpx.delete(f"{base}/external-locations/finance_bucket", params={"force": "true"})
    httpx.delete(f"{base}/credentials/finance_role", params={"force": "true"})
    httpx.delete(f"{base}/catalogs/finance", params={"force": "true"})


if __name__ == "__main__":
    if url := os.environ.get("UC_BASE_URL"):
        config.host = url
        SERVER = url.split("/api/")[0]
    asyncio.run(main())
