# /// script
# requires-python = ">=3.11"
# dependencies = ["unitycatalog-client==0.8.0", "obstore==0.11.1"]
#
# [tool.docs-factory]
# compose = "../../../../../envs/uc-local/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# env = { S3_ENDPOINT = "http://s3.uc-local.localhost:9000", S3_ACCESS_KEY_ID = "rustfs-root", S3_SECRET_ACCESS_KEY = "rustfs-root-secret", S3_ROLE_ARN = "arn:aws:iam:::role/lake" }
# claims."python-sdk" = [
#   { journey = "credential.create", region = "create-credential", api = "CredentialsApi.create_credential" },
#   { journey = "location.create", region = "create-location", api = "ExternalLocationsApi.create_external_location" },
#   { journey = "credentials.vend-path", region = "verify", api = "generate_temporary_path_credentials" },
#   { journey = "credential.update", region = "static-keys", api = "CredentialsApi.update_credential" },
#   { journey = "location.update", region = "update-location", api = "ExternalLocationsApi.update_external_location" },
#   { journey = "storage.delete", region = "delete" },
# ]
# ///
"""Register S3-compatible storage with Unity Catalog, and check what it vends.

Start a store with a bucket named `lake`: one of the docs' environments
(`uc-docs-env/uc-local` for RustFS, `uc-docs-env/uc-aistor` for MinIO AIStor,
`uc-docs-env/uc-vast` for a VAST cluster) or your own. Then export the store's
S3 endpoint in `S3_ENDPOINT`, its access key pair in `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY`, and the role to assume on its STS in `S3_ROLE_ARN`
(any `arn:` value for a store that ignores roles), and run this script:

    uv run s3_compatible.py

It creates the bucket if it's missing, registers it, checks that vended
sessions reach only their path, and deletes what it registered.
"""

# --8<-- [start:connect]
import os

import obstore
from obstore.store import S3Store
from unitycatalog.client import (
    ApiClient,
    Configuration,
    CreateCredentialRequest,
    CreateExternalLocation,
    CredentialPurpose,
    CredentialsApi,
    ExternalLocationsApi,
    GenerateTemporaryPathCredential,
    PathOperation,
    S3CompatibleAccessKeyRequest,
    TemporaryCredentialsApi,
    UpdateCredentialRequest,
    UpdateExternalLocation,
)

config = Configuration(host="http://localhost:8080/api/2.1/unity-catalog")
# --8<-- [end:connect]

import asyncio  # noqa: E402
import subprocess  # noqa: E402

from obstore.exceptions import GenericError, PermissionDeniedError  # noqa: E402
from unitycatalog.client.exceptions import (  # noqa: E402
    BadRequestException,
    NotFoundException,
)

ENDPOINT = os.environ["S3_ENDPOINT"]


async def main() -> None:
    async with ApiClient(config) as api:
        credentials = CredentialsApi(api)
        locations = ExternalLocationsApi(api)
        vending = TemporaryCredentialsApi(api)
        await _reset(credentials, locations)

        # --8<-- [start:create-credential]
        cred = await credentials.create_credential(
            CreateCredentialRequest(
                name="lake_storage",
                purpose=CredentialPurpose.STORAGE,
                s3_compatible_access_key=S3CompatibleAccessKeyRequest(
                    access_key_id=os.environ["S3_ACCESS_KEY_ID"],
                    secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],
                    role_arn=os.environ["S3_ROLE_ARN"],
                ),
                comment="Read/write on s3://lake",
            )
        )
        print(cred.s3_compatible_access_key)
        # --8<-- [end:create-credential]
        _check_secret_not_returned(cred)

        # --8<-- [start:create-location]
        location = await locations.create_external_location(
            CreateExternalLocation(
                name="lake",
                url="s3://lake",
                credential_name="lake_storage",
                endpoint=os.environ["S3_ENDPOINT"],
                path_style_access=True,
            )
        )
        print(location.url, location.endpoint, location.path_style_access)
        # --8<-- [end:create-location]
        assert location.endpoint == ENDPOINT, (location.endpoint, ENDPOINT)
        await _check_endpoint_required(locations)

        # --8<-- [start:verify]
        vended = await vending.generate_temporary_path_credentials(
            GenerateTemporaryPathCredential(
                url="s3://lake/landing",
                operation=PathOperation.PATH_READ_WRITE,
            )
        )
        keys = vended.aws_temp_credentials
        settings = vended.external_location_settings.s3_compatible
        print(settings.endpoint, settings.region, settings.path_style_access)

        store = S3Store(
            "lake",
            prefix="landing",
            endpoint=settings.endpoint,
            region=settings.region,
            access_key_id=keys.access_key_id,
            secret_access_key=keys.secret_access_key,
            session_token=keys.session_token,
            client_options={"allow_http": True},
        )
        await obstore.put_async(store, "hello.txt", b"vended by Unity Catalog\n")
        print([meta["path"] for meta in await obstore.list(store).collect_async()])
        # --8<-- [end:verify]
        assert settings.endpoint == ENDPOINT, settings
        assert settings.path_style_access is True, settings
        assert keys.session_token, keys
        await _check_scoped(vending, vended)

        # --8<-- [start:static-keys]
        await credentials.update_credential(
            name="lake_storage",
            update_credential_request=UpdateCredentialRequest(
                s3_compatible_access_key=S3CompatibleAccessKeyRequest(
                    access_key_id=os.environ["S3_ACCESS_KEY_ID"],
                    secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],
                ),
            ),
        )
        endpoint_only = await vending.generate_temporary_path_credentials(
            GenerateTemporaryPathCredential(
                url="s3://lake/landing", operation=PathOperation.PATH_READ
            )
        )
        print(endpoint_only.aws_temp_credentials)  # None: bring your own keys
        print(endpoint_only.external_location_settings.s3_compatible.endpoint)
        # --8<-- [end:static-keys]
        assert endpoint_only.aws_temp_credentials is None, endpoint_only
        assert (
            endpoint_only.external_location_settings.s3_compatible.endpoint == ENDPOINT
        )

        # --8<-- [start:update-location]
        await locations.update_external_location(
            name="lake",
            update_external_location=UpdateExternalLocation(
                path_style_access=False,
            ),
        )
        # --8<-- [end:update-location]
        await _check_virtual_hosted(credentials, vending)
        await _check_in_use(locations, api)

        # --8<-- [start:delete]
        await locations.delete_external_location(name="lake")
        await credentials.delete_credential(name="lake_storage")
        # --8<-- [end:delete]


def _check_secret_not_returned(cred) -> None:
    """The response carries the key ID and role, never the secret."""
    key = cred.s3_compatible_access_key
    assert key.access_key_id == os.environ["S3_ACCESS_KEY_ID"], key
    assert key.role_arn == os.environ["S3_ROLE_ARN"], key
    assert "secret_access_key" not in key.model_dump(), key
    assert cred.aws_iam_role is None, cred


async def _check_endpoint_required(locations: ExternalLocationsApi) -> None:
    """A location of an S3-compatible credential needs an endpoint."""
    try:
        await locations.create_external_location(
            CreateExternalLocation(
                name="no_endpoint", url="s3://lake-two", credential_name="lake_storage"
            )
        )
    except BadRequestException:
        pass
    else:
        raise AssertionError("a location without an endpoint was accepted")


def _store(vended, prefix: str | None = None) -> S3Store:
    keys = vended.aws_temp_credentials
    settings = vended.external_location_settings.s3_compatible
    assert settings.path_style_access, settings
    return S3Store(
        "lake",
        prefix=prefix,
        endpoint=settings.endpoint,
        region=settings.region,
        access_key_id=keys.access_key_id,
        secret_access_key=keys.secret_access_key,
        session_token=keys.session_token,
        client_options={"allow_http": True},
    )


async def _check_scoped(vending: TemporaryCredentialsApi, vended) -> None:
    """A vended session reaches only its path, and only with its privilege."""
    bucket = _store(vended)
    for denied in (
        obstore.put_async(bucket, "curated/x.txt", b"no"),
        obstore.list(bucket, prefix="curated/").collect_async(),
        obstore.get_async(bucket, "landing-other/x.txt"),
    ):
        await _assert_denied(denied)
    assert await (await obstore.get_async(bucket, "landing/hello.txt")).bytes_async()

    read = await vending.generate_temporary_path_credentials(
        GenerateTemporaryPathCredential(
            url="s3://lake/landing", operation=PathOperation.PATH_READ
        )
    )
    reader = _store(read, "landing")
    assert await (await obstore.get_async(reader, "hello.txt")).bytes_async()
    await _assert_denied(obstore.put_async(reader, "nope.txt", b"no"))


async def _assert_denied(request) -> None:
    """The store answers 403 AccessDenied; obstore raises a list's 403 as generic."""
    try:
        await request
    except PermissionDeniedError:
        return
    except GenericError as exc:
        assert "AccessDenied" in str(exc), exc
        return
    raise AssertionError("vended credentials reached outside their path or privilege")


async def _check_virtual_hosted(
    credentials: CredentialsApi, vending: TemporaryCredentialsApi
) -> None:
    """After the update, vends tell clients to send virtual-hosted requests."""
    await credentials.update_credential(
        name="lake_storage",
        update_credential_request=UpdateCredentialRequest(
            s3_compatible_access_key=S3CompatibleAccessKeyRequest(
                access_key_id=os.environ["S3_ACCESS_KEY_ID"],
                secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],
                role_arn=os.environ["S3_ROLE_ARN"],
            ),
        ),
    )
    vended = await vending.generate_temporary_path_credentials(
        GenerateTemporaryPathCredential(
            url="s3://lake/landing", operation=PathOperation.PATH_READ
        )
    )
    settings = vended.external_location_settings.s3_compatible
    assert settings.path_style_access is False, settings
    assert settings.endpoint == ENDPOINT, settings


async def _check_in_use(locations: ExternalLocationsApi, api: ApiClient) -> None:
    """Changing a location's endpoint while a volume lives under it needs force."""
    from unitycatalog.client import (
        CatalogsApi,
        CreateCatalog,
        CreateSchema,
        CreateVolumeRequestContent,
        SchemasApi,
        VolumesApi,
        VolumeType,
    )

    await CatalogsApi(api).create_catalog(CreateCatalog(name="lake_check"))
    await SchemasApi(api).create_schema(
        CreateSchema(name="s", catalog_name="lake_check")
    )
    await VolumesApi(api).create_volume(
        CreateVolumeRequestContent(
            catalog_name="lake_check",
            schema_name="s",
            name="files",
            volume_type=VolumeType.EXTERNAL,
            storage_location="s3://lake/volumes/files",
        )
    )
    try:
        try:
            await locations.update_external_location(
                name="lake",
                update_external_location=UpdateExternalLocation(
                    endpoint="http://other.example:9000"
                ),
            )
        except BadRequestException:
            pass
        else:
            raise AssertionError("an in-use location's endpoint changed without force")
    finally:
        await CatalogsApi(api).delete_catalog(name="lake_check", force=True)


async def _reset(credentials: CredentialsApi, locations: ExternalLocationsApi) -> None:
    from unitycatalog.client import CatalogsApi

    for delete in (
        CatalogsApi(locations.api_client).delete_catalog(name="lake_check", force=True),
        locations.delete_external_location(name="no_endpoint", force=True),
        locations.delete_external_location(name="lake", force=True),
        credentials.delete_credential(name="lake_storage", force=True),
    ):
        try:
            await delete
        except NotFoundException:
            pass


def _make_bucket() -> None:
    env = {
        **os.environ,
        "AWS_ACCESS_KEY_ID": os.environ["S3_ACCESS_KEY_ID"],
        "AWS_SECRET_ACCESS_KEY": os.environ["S3_SECRET_ACCESS_KEY"],
        "AWS_ENDPOINT_URL_S3": ENDPOINT,
    }
    listed = subprocess.run(
        ["aws", "s3", "ls", "s3://lake"], env=env, capture_output=True, check=False
    )
    if listed.returncode != 0:
        subprocess.run(["aws", "s3", "mb", "s3://lake"], env=env, check=True)


if __name__ == "__main__":
    if url := os.environ.get("UC_BASE_URL"):
        config.host = url
    _make_bucket()
    asyncio.run(main())
