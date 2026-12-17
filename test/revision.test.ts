import { expect, test } from "bun:test"
import { revision } from "../scripts/revision.ts"

test("the menu and performance panel can identify a CI deployment without a checkout", () => {
  for (const key of ["WORKERS_CI_COMMIT_SHA", "CF_PAGES_COMMIT_SHA", "GITHUB_SHA"])
    expect(revision({ [key]: "A912D3F03" }, () => "deadbee")).toBe("a912d3f")
})

test("only hexadecimal commits can enter the game page, with a fallback for source archives", () => {
  expect(revision({ GITHUB_SHA: "<b>invalid</b>" }, () => "2a232c88bb\n")).toBe("2a232c8")
  expect(revision({}, () => { throw new Error("no git") })).toBe("local")
})
