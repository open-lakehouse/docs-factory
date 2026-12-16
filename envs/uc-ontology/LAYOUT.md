# Environment `uc-docs` — gateway http://localhost:8080

## Gateway routes

| Listener | Prefix | Service (cluster) | Upstream | Rewrite |
| --- | --- | --- | --- | --- |
| shared :8080 | `/api/2.1/unity-catalog` | `unitycatalog` | unitycatalog:8080 | — |
| shared :8080 | `/unity-catalog` | `unitycatalog` | unitycatalog:8080 | — |
| shared :8080 | `/omnigent` | `omnigent` | omnigent:8000 | — |
| dedicated :9000 | `/` | `rustfs` | rustfs:9000 | — |

## Services

| Module | Service | Role | Placement | Endpoints |
| --- | --- | --- | --- | --- |
| `envoy` | `envoy` | `gateway` | container `envoy` | http:10000 |
| `omnigent` | `omnigent` | `agent_platform` | container `omnigent` | ui:8000 |
| `omnigent` | `omnigent-host` | `agent_platform` | container `omnigent-host` | — |
| `postgres` | `db` | `relational_db` | container `db` | sql:5432 |
| `rustfs` | `rustfs` | `object_store` | container `rustfs` | s3:9000 |
| `unity-catalog-oss` | `unitycatalog` | `data_catalog` | container `unitycatalog` | rest:8080, rest_alias:8080 |
