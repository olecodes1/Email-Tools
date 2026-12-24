import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearSpam,
  deleteAccount,
  getAccounts,
  getRuns,
  health,
  intervalLabel,
  saveAccount,
  setSchedule,
  when,
} from "./spam";

function reply(body: unknown, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => body,
  } as Response;
}

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(reply(body, status));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const account = {
  id: "abc",
  address: "me@gmail.com",
  provider: "gmail",
  host: "imap.gmail.com",
  port: 993,
  spamMailbox: "[Gmail]/Spam",
  autoClear: false,
  intervalHours: 12,
  nextRunAt: null,
  lastRunAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  hasPassword: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("spam client", () => {
  it("reads the health of the API", async () => {
    stubFetch({ ok: true, database: "connected", mail: "imap" });
    expect(await health()).toEqual({ ok: true, database: "connected", mail: "imap" });
  });

  it("reads the saved mailboxes", async () => {
    stubFetch({ accounts: [account] });
    expect(await getAccounts()).toHaveLength(1);
  });

  it("sends the mailbox to the server", async () => {
    const fetchMock = stubFetch({ account });
    await saveAccount({ address: "me@gmail.com", password: "abcd", provider: "gmail" });
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/spam/accounts");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body).password).toBe("abcd");
  });

  it("asks for a count or a delete", async () => {
    const fetchMock = stubFetch({
      run: {
        id: "r1",
        accountId: "abc",
        mode: "run",
        status: "done",
        found: 3,
        deleted: 3,
        mailbox: "[Gmail]/Spam",
        detail: "",
        startedAt: "2026-01-01T00:00:00.000Z",
        finishedAt: null,
      },
    });
    const run = await clearSpam("abc", "run");
    expect(run.deleted).toBe(3);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/spam/accounts/abc/clear");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).mode).toBe("run");
  });

  it("sends the schedule", async () => {
    const fetchMock = stubFetch({ account: { ...account, autoClear: true } });
    const saved = await setSchedule("abc", true, 6);
    expect(saved.autoClear).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/spam/accounts/abc/schedule");
  });

  it("removes a mailbox", async () => {
    const fetchMock = stubFetch({ ok: true });
    await deleteAccount("abc");
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("reads the past runs", async () => {
    stubFetch({ runs: [] });
    expect(await getRuns(5)).toEqual([]);
  });

  it("shows the server message on a bad request", async () => {
    stubFetch({ error: "That account is not saved." }, 400);
    await expect(getAccounts()).rejects.toThrow("That account is not saved.");
  });

  it("explains what to do when the API is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(getAccounts()).rejects.toThrow(/npm run server/);
  });
});

describe("labels", () => {
  it("names the common intervals", () => {
    expect(intervalLabel(1)).toBe("Every hour");
    expect(intervalLabel(12)).toBe("Every 12 hours");
    expect(intervalLabel(24)).toBe("Every day");
    expect(intervalLabel(168)).toBe("Every 7 days");
  });

  it("shows a missing date as not yet", () => {
    expect(when(null)).toBe("not yet");
  });

  it("shows a real date", () => {
    expect(when("2026-03-04T10:30:00.000Z")).toMatch(/2026/);
  });
});
