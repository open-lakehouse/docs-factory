# Environment `uc-aistor` — no gateway

## Direct endpoints

| Module | Service | Endpoint | Host URL |
| --- | --- | --- | --- |
| `minio-aistor` | `minio` | `s3` | http://s3.uc-aistor.localhost:9000/ |
| `unity-catalog-oss` | `unitycatalog` | `rest` | http://localhost:8080/api/2.1/unity-catalog |
| `unity-catalog-oss` | `unitycatalog` | `rest_alias` | http://localhost:8080/unity-catalog |

## Services

| Module | Service | Role | Placement | Endpoints |
| --- | --- | --- | --- | --- |
| `minio-aistor` | `minio` | `object_store` | container `minio` | s3:9000 |
| `postgres` | `db` | `relational_db` | container `db` | sql:5432 |
| `unity-catalog-oss` | `unitycatalog` | `data_catalog` | container `unitycatalog` | rest:8080, rest_alias:8080 |
