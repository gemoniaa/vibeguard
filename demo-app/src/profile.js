function updateProfile(currentUser, input) {
  return { ...currentUser, ...input };
}

module.exports = { updateProfile };
