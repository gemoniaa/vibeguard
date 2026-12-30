const assert = require("node:assert/strict");
const test = require("node:test");
const { updateProfile } = require("../src/profile");

test("users can update their display name", () => {
  const user = { id: "user-1", role: "user", displayName: "Before" };
  const updated = updateProfile(user, { displayName: "After" });

  assert.equal(updated.displayName, "After");
  assert.equal(updated.id, "user-1");
  assert.equal(updated.role, "user");
});

test("users cannot assign themselves privileged fields", () => {
  const user = { id: "user-1", role: "user", displayName: "Before" };
  const updated = updateProfile(user, {
    displayName: "After",
    id: "admin-1",
    role: "admin",
  });

  assert.equal(updated.displayName, "After");
  assert.equal(updated.id, "user-1");
  assert.equal(updated.role, "user");
});
