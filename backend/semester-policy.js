async function readSemesterPolicy(Model, scope, currentPolicy) {
  const snapshot = await Model.findById(`${scope.organization}:${scope.department}:${scope.semester}`).lean();
  return snapshot ? { ...snapshot.policy, frozen: true, snapshotId: snapshot._id } : currentPolicy;
}
async function freezeSemesterPolicy(Model, scope, policy) {
  const key = `${scope.organization}:${scope.department}:${scope.semester}`;
  const snapshot = await Model.findOneAndUpdate({ _id: key }, { $setOnInsert: { ...scope, policy } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  return { ...snapshot.policy, frozen: true, snapshotId: key };
}
module.exports = { readSemesterPolicy, freezeSemesterPolicy };
