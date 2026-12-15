# /// script
# requires-python = "==3.12.*"
# dependencies = ["unitycatalog-ai==0.8.0"]
#
# [tool.docs-factory]
# compose = "../../../../../envs/unitycatalog/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# ///
"""The two ways a call fails: an exception raised before the function runs,
and an error string returned in the result.

The regions are what a reader types into `python -m asyncio`, after the
`connect` region of run_async.py.

Start the docs' local server from `uc-docs-env/unitycatalog`:

    docker compose up -d --wait

Then run this script:

    uv run errors.py
"""

import asyncio
import logging
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
HOST = "http://localhost:8080/api/2.1/unity-catalog"


async def main() -> None:
    from unitycatalog.ai.core.client import UnitycatalogFunctionClient
    from unitycatalog.ai.core.executor.common import NO_OUTPUT_MESSAGE
    from unitycatalog.client import ApiClient, Configuration

    api = ApiClient(Configuration(host=os.environ.get("UC_BASE_URL", HOST)))
    client = UnitycatalogFunctionClient(api_client=api)
    import seed

    try:
        await seed.register_all(api)

        # Raised before the function runs: the client checks arguments
        # against the registered parameters.
        raised = None
        # --8<-- [start:raised]
        try:
            await client.execute_function_async(
                "tools.pricing.order_total",
                parameters={"quantity": "3", "unit_price": 19.99},
            )
        except ValueError as exc:
            print(
                exc
            )  # Invalid parameters provided: {'quantity': "Parameter quantity should be of type ..."}
            # --8<-- [end:raised]
            raised = exc
        assert raised is not None, "a wrong type should raise"
        assert str(raised) == (
            "Invalid parameters provided: {'quantity': \"Parameter quantity should be "
            "of type ColumnTypeName.LONG (corresponding python type <class 'int'>), "
            "but got <class 'str'>\"}."
        ), raised
        await _raises(
            client,
            {"unit_price": 19.99},
            ValueError,
            "Parameter quantity is required but not provided.",
        )
        await _raises(
            client,
            {"quantity": 3, "unit_price": 19.99, "coupon": "X"},
            ValueError,
            "Extra parameters provided that are not defined in the function's "
            "input parameters: {'coupon'}.",
        )
        # A function that doesn't exist (never registered or deleted) raises
        # AttributeError, after the client logs the server's 404.
        logger = logging.getLogger("unitycatalog.ai.core.client")
        logger.setLevel(logging.CRITICAL)
        try:
            await client.execute_function_async(
                "tools.pricing.no_such_fn", parameters={}
            )
        except AttributeError as exc:
            assert str(exc) == "'NoneType' object has no attribute 'input_params'", exc
        else:
            raise AssertionError("a missing function should raise")
        finally:
            logger.setLevel(logging.NOTSET)

        # Returned in the result: anything that goes wrong while it runs.
        # --8<-- [start:check-error]
        result = await client.execute_function_async(
            "tools.pricing.checked_total",
            parameters={"quantity": 0, "unit_price": 19.99},
        )
        if result.error:
            print(
                result.error.splitlines()[-1]
            )  # ValueError: quantity must be at least 1
        else:
            print(result.value)
        # --8<-- [end:check-error]
        assert result.value is None, result
        assert result.error.startswith("Traceback (most recent call last):"), result
        assert (
            result.error.splitlines()[-1] == "ValueError: quantity must be at least 1"
        )
        ok = await client.execute_function_async(
            "tools.pricing.checked_total",
            parameters={"quantity": 2, "unit_price": 19.99},
        )
        assert ok.error is None and ok.value == 39.98, ok

        # A falsy return value comes back as itself; only None becomes the
        # notice in value.
        zero = await client.execute_function_async(
            "tools.pricing.order_total", parameters={"quantity": 0, "unit_price": 19.99}
        )
        assert zero.error is None and zero.value == 0.0, zero
        await client.create_python_function_async(
            func=_returns_none, catalog="tools", schema="pricing"
        )
        none = await client.execute_function_async(
            "tools.pricing._returns_none", parameters={"x": 1}
        )
        assert none.error is None and none.value == NO_OUTPUT_MESSAGE, none

        # A list argument works on every call, in both execution modes.
        from unitycatalog.ai.core.client import UnitycatalogFunctionClient

        params = {"items": ["a", "b"]}
        local = UnitycatalogFunctionClient(api_client=api, execution_mode="local")
        for c in (client, client, local, local):
            r = await c.execute_function_async(
                "tools.pricing.count_items", parameters=params
            )
            assert r.error is None and r.value == 2, r

        # The result has exactly these fields.
        import dataclasses

        from unitycatalog.ai.core.base import FunctionExecutionResult

        assert [f.name for f in dataclasses.fields(FunctionExecutionResult)] == [
            "error",
            "format",
            "value",
            "truncated",
        ]
        assert ok.format == "SCALAR" and ok.truncated is None, ok

        await seed.drop_all(api)
    finally:
        await api.close()


def _returns_none(x: int) -> str:
    """Return nothing.

    Args:
        x: Ignored.
    """
    return None


async def _raises(client, parameters, kind, message) -> None:
    try:
        await client.execute_function_async(
            "tools.pricing.order_total", parameters=parameters
        )
    except kind as exc:
        assert str(exc) == message, exc
    else:
        raise AssertionError(f"{parameters} should raise {kind.__name__}")


if __name__ == "__main__":
    asyncio.run(main())
