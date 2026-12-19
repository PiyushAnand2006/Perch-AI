const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const scrypt = promisify(crypto.scrypt);
const repo = "https://api.github.com/repos/PiyushAnand2006/Perch-AI/releases";
const limit = 16 * 1024 * 1024;

// A separate encrypted file per device avoids concurrent writers sharing a file.
function validate(data) {
  const uuid = s => typeof s === "string" && /^[a-f0-9-]{36}$/i.test(s);
  const text = s => typeof s === "string";
  if (!Array.isArray(data?.sessions) || !Array.isArray(data.docs) ||
      !Array.isArray(data.deleted) || !data.deleted.every(uuid) ||
      !data.docs.every(d => uuid(d.id) && text(d.name) && text(d.text)) ||
      !data.sessions.every(s => uuid(s.id) && s.save === true && text(s.title) &&
        ["Interview","Meeting","Mock interview"].includes(s.mode) &&
        Number.isFinite(s.start) && (!s.count || (Number.isInteger(s.count) && s.count>=3 && s.count<=12)) &&
        (!s.language || text(s.language)) && Array.isArray(s.docs) && s.docs.every(uuid) &&
        Array.isArray(s.lines) && s.lines.every(l => text(l.text) && ["mic","system","mock"].includes(l.source)) &&
        Array.isArray(s.answers) && s.answers.every(a => text(a.text) && text(a.action)))) {
    throw Error("Invalid Perch sync data");
  }
}
function merge(local, incoming) {
  validate(local);
  validate(incoming);
  const result = {deleted:[...new Set([...local.deleted,...incoming.deleted])]};
  const deleted = new Set(result.deleted);
  for (const field of ["sessions","docs"]) {
    const rows = new Map(local[field].map(row => [row.id, row]));
    for (const row of incoming[field]) {
      const old = rows.get(row.id);
      if (!old || (row.updated || 0) > (old.updated || 0)) rows.set(row.id,row);
    }
    result[field] = [...rows.values()].filter(row=>!deleted.has(row.id));
  }
  return result;
}
async function syncFolder(folder, password, device, local) {
  validate(local);
  if (typeof password !== "string" || password.length < 12 || password.length > 256 ||
      !/^[a-f0-9-]{36}$/.test(device)) throw Error("Invalid sync settings");
  const files = (await fs.readdir(folder)).filter(f => /^Perch-[a-f0-9-]{36}\.sync$/i.test(f));
  if (files.length > 32) throw Error("Too many sync files");
  let result = local;
  for (const file of files) {
    const name = path.join(folder, file);
    const stat = await fs.lstat(name);
    if (!stat.isFile() || stat.size > limit || stat.size < 45) throw Error("Invalid sync file");
    const bytes = await fs.readFile(name);
    const key = await scrypt(password, bytes.subarray(0,16), 32);
    const dec = crypto.createDecipheriv("aes-256-gcm",key,bytes.subarray(16,28));
    dec.setAuthTag(bytes.subarray(28,44));
    const clear = Buffer.concat([dec.update(bytes.subarray(44)),dec.final()]);
    result = merge(result, JSON.parse(clear.toString("utf8")));
  }
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm",await scrypt(password,salt,32),iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(result),"utf8"),cipher.final()]);
  if (payload.length+44 > limit) throw Error("Sync data too large");
  const dest = path.join(folder, "Perch-"+device+".sync");
  const temp = dest+"."+crypto.randomUUID()+".tmp";
  await fs.writeFile(temp, Buffer.concat([salt,iv,cipher.getAuthTag(),payload]), {flag:"wx"});
  await fs.rename(temp,dest);
  return result;
}

function newer(version, current) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false;
  const v = version.split(".").map(Number), c = current.split(".").map(Number);
  const i = v.findIndex((n,i)=>n!==c[i]);
  return i >= 0 && v[i] > c[i];
}
async function latest(current, edition, token) {
  const headers = {Accept:"application/vnd.github+json"};
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(repo+"/latest", {headers, redirect:"error",signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error("Could not read releases. Check private repository access and internet.");
  const release = await response.json();
  const version = release.tag_name.replace(/^v/,"");
  if (!newer(version,current)) return null;
  const name = "Perch-"+edition+"-Setup-"+version+"-x64.exe";
  const asset = release.assets.find(a=>a.name===name);
  if (!asset || !Number.isSafeInteger(asset.id) || !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
      !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 2147483648)
    throw Error("No verifiable installer for this edition.");
  return {name,version,id:asset.id,size:asset.size,digest:asset.digest};
}
async function downloadUpdate(asset,token,folder) {
  const headers = {Accept:"application/octet-stream"};
  if (token) headers.Authorization = "Bearer " + token;
  let r = await fetch(repo+"/assets/"+asset.id, {headers,redirect:"manual"});
  if (r.status===302) {
    const location = new URL(r.headers.get("location"));
    if (location.protocol!=="https:" || !location.hostname.endsWith(".githubusercontent.com"))
      throw Error("Unexpected GitHub download location.");
    r = await fetch(location, {redirect:"error"});
  }
  if (!r.ok) throw Error("Download failed.");
  const sha = crypto.createHash("sha256");
  let size=0;
  const check = new Transform({transform(chunk,enc,cb) {
    size+=chunk.length;
    if(size>asset.size) return cb(Error("Unexpected installer size"));
    sha.update(chunk); cb(null,chunk);
  }});
  const temp=path.join(folder,crypto.randomUUID()+".part");
  const dest=path.join(folder,asset.name);
  try {
    await pipeline(Readable.fromWeb(r.body),check,require("node:fs").createWriteStream(temp,{flags:"wx"}));
    if (asset.size!==size || "sha256:"+sha.digest("hex")!==asset.digest) throw Error("Installer verification failed.");
    await fs.copyFile(temp,dest,require("node:fs").constants.COPYFILE_EXCL);
    return dest;
  } finally {
    await fs.rm(temp,{force:true});
  }
}
module.exports = {syncFolder, latest, downloadUpdate};
