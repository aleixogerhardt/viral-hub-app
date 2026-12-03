import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { getAppUrl, getRedirectUri, hasPublicMediaBase } from "../src/lib/meta/config";
import { buildOAuthUrl } from "../src/lib/meta/oauth";
import { META_SCOPES } from "../src/lib/constants";

const original = {
  base: process.env.PUBLIC_MEDIA_BASE_URL,
  appUrl: process.env.APP_URL,
  redirect: process.env.META_REDIRECT_URI,
  nodeEnv: process.env.NODE_ENV,
};

function setEnv(base: string | undefined, nodeEnv: string | undefined = "development") {
  const env = process.env as Record<string, string | undefined>;
  if (base === undefined) delete env.PUBLIC_MEDIA_BASE_URL;
  else env.PUBLIC_MEDIA_BASE_URL = base;
  if (nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = nodeEnv;
}

after(() => {
  setEnv(original.base, original.nodeEnv);
  if (original.appUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = original.appUrl;
  if (original.redirect === undefined) delete process.env.META_REDIRECT_URI;
  else process.env.META_REDIRECT_URI = original.redirect;
});

describe("hasPublicMediaBase", () => {
  it("exige base configurada e URL válida", () => {
    setEnv(undefined);
    assert.equal(hasPublicMediaBase(), false);
    setEnv("não é uma url");
    assert.equal(hasPublicMediaBase(), false);
  });

  it("aceita HTTPS público", () => {
    setEnv("https://media.exemplo.com");
    assert.equal(hasPublicMediaBase(), true);
    setEnv("https://media.exemplo.com/base/");
    assert.equal(hasPublicMediaBase(), true);
  });

  it("aceita localhost somente fora de produção", () => {
    setEnv("http://localhost:3000", "development");
    assert.equal(hasPublicMediaBase(), true);
    setEnv("http://127.0.0.1:3000", "test");
    assert.equal(hasPublicMediaBase(), true);
    setEnv("http://localhost:3000", "production");
    assert.equal(hasPublicMediaBase(), false);
  });

  it("rejeita HTTP público, inclusive em desenvolvimento", () => {
    setEnv("http://media.exemplo.com", "development");
    assert.equal(hasPublicMediaBase(), false);
  });
});

describe("URLs da aplicação", () => {
  it("deriva APP_URL e redirect URI sem barra final", () => {
    process.env.APP_URL = "https://app.exemplo.com/";
    delete process.env.META_REDIRECT_URI;
    assert.equal(getAppUrl(), "https://app.exemplo.com");
    assert.equal(getRedirectUri(), "https://app.exemplo.com/api/meta/oauth/callback");
  });

  it("permite sobrescrever a redirect URI", () => {
    process.env.APP_URL = "https://app.exemplo.com";
    process.env.META_REDIRECT_URI = "https://outro.exemplo.com/oauth";
    assert.equal(getRedirectUri(), "https://outro.exemplo.com/oauth");
  });
});

describe("URL de autorização da Meta", () => {
  const oauthOriginal = {
    appId: process.env.META_APP_ID,
    appSecret: process.env.META_APP_SECRET,
    apiVersion: process.env.META_API_VERSION,
    configId: process.env.META_CONFIG_ID,
    appUrl: process.env.APP_URL,
    redirect: process.env.META_REDIRECT_URI,
  };

  function restore(name: string, value: string | undefined) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }

  after(() => {
    restore("META_APP_ID", oauthOriginal.appId);
    restore("META_APP_SECRET", oauthOriginal.appSecret);
    restore("META_API_VERSION", oauthOriginal.apiVersion);
    restore("META_CONFIG_ID", oauthOriginal.configId);
    restore("APP_URL", oauthOriginal.appUrl);
    restore("META_REDIRECT_URI", oauthOriginal.redirect);
  });

  it("usa scope quando META_CONFIG_ID não está definido", () => {
    process.env.META_APP_ID = "123456";
    process.env.META_APP_SECRET = "segredo";
    process.env.META_API_VERSION = "v23.0";
    process.env.APP_URL = "https://app.exemplo.com";
    delete process.env.META_REDIRECT_URI;
    delete process.env.META_CONFIG_ID;

    const url = new URL(buildOAuthUrl("state-123"));
    assert.equal(url.searchParams.get("scope"), META_SCOPES.join(","));
    assert.equal(url.searchParams.get("config_id"), null);
    assert.equal(url.searchParams.get("redirect_uri"), "https://app.exemplo.com/api/meta/oauth/callback");
  });

  it("usa config_id e não envia scope quando META_CONFIG_ID está definido", () => {
    process.env.META_CONFIG_ID = "987654321";
    const url = new URL(buildOAuthUrl("state-456"));
    assert.equal(url.searchParams.get("config_id"), "987654321");
    assert.equal(url.searchParams.get("scope"), null);
    assert.equal(url.searchParams.get("override_default_response_type"), "true");
    assert.equal(url.searchParams.get("response_type"), "code");
  });
});
