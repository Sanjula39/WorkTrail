import assert from "node:assert/strict";
import { test } from "node:test";
import { parseJiraDomains, pickAllowedSite, siteStillAllowed } from "../lib/sites.ts";

test("a saved sign-in stops working once its site is taken off the list", () => {
  assert.equal(siteStillAllowed("https://mine.atlassian.net", ["mine.atlassian.net", "her.atlassian.net"]), true);
  assert.equal(siteStillAllowed("https://Mine.Atlassian.net/", ["her.atlassian.net"]), false);
  assert.equal(siteStillAllowed("https://her.atlassian.net", ["her.atlassian.net"]), true);
  assert.equal(siteStillAllowed("not a url", ["her.atlassian.net"]), false);
  assert.equal(siteStillAllowed("https://her.atlassian.net", []), false);
});

test("JIRA_DOMAIN accepts one site or a list, written loosely", () => {
  assert.deepEqual(parseJiraDomains("mine.atlassian.net"), ["mine.atlassian.net"]);
  assert.deepEqual(parseJiraDomains(" https://Mine.atlassian.net/jira , her.atlassian.net;her.atlassian.net\nthird.atlassian.net "), [
    "mine.atlassian.net",
    "her.atlassian.net",
    "third.atlassian.net",
  ]);
  assert.deepEqual(parseJiraDomains(""), []);
  assert.deepEqual(parseJiraDomains(undefined), []);
});

const sites = [
  { id: "1", url: "https://other.atlassian.net" },
  { id: "2", url: "https://her.atlassian.net" },
  { id: "3", url: "https://mine.atlassian.net" },
];

test("each person lands on their own allowed site", () => {
  const allowed = ["mine.atlassian.net", "her.atlassian.net"];
  assert.equal(pickAllowedSite([sites[1]], allowed)?.id, "2");
  assert.equal(pickAllowedSite([sites[2]], allowed)?.id, "3");
});

test("someone on several allowed sites gets the first one listed", () => {
  assert.equal(pickAllowedSite(sites, ["mine.atlassian.net", "her.atlassian.net"])?.id, "3");
  assert.equal(pickAllowedSite(sites, ["her.atlassian.net", "mine.atlassian.net"])?.id, "2");
});

test("accounts with no allowed site are refused", () => {
  assert.equal(pickAllowedSite([sites[0]], ["mine.atlassian.net", "her.atlassian.net"]), null);
  assert.equal(pickAllowedSite([{ url: "not a url" }], ["mine.atlassian.net"]), null);
  assert.equal(pickAllowedSite(sites, []), null);
});
