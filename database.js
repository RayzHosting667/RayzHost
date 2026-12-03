const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "data.json");

function read() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); }
  catch { return { users: {}, vps: {} }; }
}
function write(data) {
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  try { fs.chmodSync(FILE, 0o600); } catch {}
}
function getUser(id) {
  return read().users[String(id)] || null;
}
function saveToken(id, encryptedToken, profile = {}) {
  const d = read();
  const key = String(id);
  d.users[key] = { ...(d.users[key] || {}), token: encryptedToken, profile, updatedAt: new Date().toISOString() };
  write(d);
}
function getVps(id) {
  return read().vps[String(id)] || [];
}
function addVps(id, vps) {
  const d = read();
  const key = String(id);
  d.vps[key] ||= [];
  d.vps[key].push(vps);
  write(d);
}
function updateVps(id, projectId, patch) {
  const d = read();
  const list = d.vps[String(id)] || [];
  const item = list.find(v => v.projectId === projectId);
  if (item) Object.assign(item, patch);
  write(d);
}
function removeVps(id, projectId) {
  const d = read();
  d.vps[String(id)] = (d.vps[String(id)] || []).filter(v => v.projectId !== projectId);
  write(d);
}
module.exports = { getUser, saveToken, getVps, addVps, updateVps, removeVps };
