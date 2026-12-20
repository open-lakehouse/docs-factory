// pageEnvironment: a page's scripts → the one stack they need and its commands.
import { expect, test } from "bun:test";
import {
  declaredEnvironment,
  environmentGuide,
  pageEnvironment,
  portList,
} from "../environment.mjs";

const REGISTRY = {
  "unitycatalog/compose.yaml": { title: "UC", ports: [8080], clientEnv: {} },
  "unitycatalog/compose.aws.yaml": {
    title: "UC with S3",
    ports: [8080, 9000],
    clientEnv: { AWS_ENDPOINT_URL: "http://localhost:9000" },
  },
};
const OPTS = {
  registry: REGISTRY,
  bundle: "uc-docs-env",
  archiveBase: "https://d.io/env",
};
const py = (environment) => ({ kind: "python", environment });

test("no environment when no script needs one", () => {
  expect(pageEnvironment([py(null)], OPTS)).toBeNull();
  expect(pageEnvironment([], OPTS)).toBeNull();
});

test("the default compose starts without -f", () => {
  const env = pageEnvironment([py("unitycatalog/compose.yaml")], OPTS);
  expect(env.commands).toEqual([
    "curl -fsSL https://d.io/env/unitycatalog.tar.gz | tar -xz",
    "cd uc-docs-env/unitycatalog && docker compose up -d --wait",
  ]);
  expect(env.stop).toBe("docker compose down");
});

test("a secret the stack needs is generated before it starts, unless already set", () => {
  const registry = { "uc-mlflow/compose.yaml": { title: "MLflow", mintedEnv: ["KEK"] } };
  const env = pageEnvironment([py("uc-mlflow/compose.yaml")], { ...OPTS, registry });
  expect(env.commands).toEqual([
    "curl -fsSL https://d.io/env/uc-mlflow.tar.gz | tar -xz",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a shell expansion, not a template
    'export KEK="${KEK:-$(openssl rand -base64 32)}"',
    "cd uc-docs-env/uc-mlflow && docker compose up -d --wait",
  ]);
});

test("a variant passes -f and exports its client env", () => {
  const shell = { kind: "shell", environment: "unitycatalog/compose.aws.yaml" };
  const env = pageEnvironment([py("unitycatalog/compose.aws.yaml"), shell], OPTS);
  expect(env.commands.slice(1)).toEqual([
    "cd uc-docs-env/unitycatalog && docker compose -f compose.aws.yaml up -d --wait",
    "export AWS_ENDPOINT_URL=http://localhost:9000",
  ]);
  expect(env.ports).toEqual([8080, 9000]);
});

test("scripts needing two stacks are an error", () => {
  expect(() =>
    pageEnvironment([py("unitycatalog/compose.yaml"), py("unitycatalog/compose.aws.yaml")], OPTS),
  ).toThrow("more than one environment");
});

test("portList reads as prose", () => {
  expect(portList([8080])).toBe("8080");
  expect(portList([8080, 9000])).toBe("8080 and 9000");
  expect(portList([1, 2, 3])).toBe("1, 2, and 3");
});

test("a page can declare its environment without owning scripts", () => {
  const body =
    'Intro.\n\n:::prerequisites{environment="unitycatalog/compose.aws.yaml"}\n- x\n:::\n';
  const declared = declaredEnvironment(body);
  expect(declared).toBe("unitycatalog/compose.aws.yaml");
  expect(pageEnvironment([], { ...OPTS, declared }).title).toBe("UC with S3");
  expect(() => pageEnvironment([py("unitycatalog/compose.yaml")], { ...OPTS, declared })).toThrow(
    "more than one environment",
  );
  expect(declaredEnvironment(":::prerequisites\n:::\n")).toBeNull();
});

test("environmentGuide: the registry guide, else the site's, never the page itself", () => {
  const pages = { "how-to/run": "Run", "how-to/s3": "S3" };
  const resolve = (bucket, slug) =>
    pages[`${bucket}/${slug}`]
      ? { href: `/${bucket}/${slug}`, title: pages[`${bucket}/${slug}`] }
      : null;
  const siteGuide = { bucket: "how-to", slug: "run" };
  const env = { guide: "how-to/s3#start" };
  expect(environmentGuide(env, { siteGuide, resolve })).toEqual({
    href: "/how-to/s3#start",
    title: "S3",
  });
  expect(environmentGuide(env, { siteGuide, resolve, self: "/how-to/s3" })).toEqual({
    href: "/how-to/run",
    title: "Run",
  });
  expect(environmentGuide({ guide: "how-to/gone" }, { siteGuide, resolve }).href).toBe(
    "/how-to/run",
  );
  expect(environmentGuide({}, { siteGuide, resolve, self: "/how-to/run" })).toBeNull();
});
