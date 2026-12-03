require("dotenv").config();

const { Telegraf, Markup, RichMessage } = require("@icanseeuanywhere/telekaf");
const { RailwayAPI } = require("./services/railway-api");
const { encrypt, decrypt } = require("./services/encryption");
const db = require("./database/database");
const crypto = require("crypto");
const path = require("path");

const { RichHTMLBuilder: HTML } = RichMessage;

const REQUIRED = ["BOT_TOKEN", "TOKEN_ENCRYPTION_KEY"];
for (const key of REQUIRED) {
  if (!process.env[key]) {
    console.error(`Missing environment variable: ${key}`);
    process.exit(1);
  }
}

const OS_LIST = {
  ubuntu2404: {
    label: "Ubuntu 24.04 LTS",
    image: process.env.IMAGE_UBUNTU_2404,
  },
  ubuntu2204: {
    label: "Ubuntu 22.04 LTS",
    image: process.env.IMAGE_UBUNTU_2204,
  },
  debian12: {
    label: "Debian 12",
    image: process.env.IMAGE_DEBIAN_12,
  },
};

const bot = new Telegraf(process.env.BOT_TOKEN);
const pending = new Map();
const slideIndex = new Map();

function rich(title, paragraphs = []) {
  const b = new HTML().heading(1, title);
  for (const p of paragraphs) b.paragraph(p);
  return b.build();
}

async function sendRich(ctx, title, paragraphs = [], keyboard = []) {
  const msg = rich(title, paragraphs);
  const extra = keyboard.length
    ? { reply_markup: Markup.inlineKeyboard(keyboard).reply_markup }
    : {};
  return ctx.sendRichMessage(msg, extra);
}

function homeKeyboard() {
  return [
    [Markup.button.callback("🚀 Create VPS", "create_menu")],
    [Markup.button.callback("🖥️ My VPS", "my_vps"), Markup.button.callback("🔑 Connect Token", "connect_token")],
    [Markup.button.callback("📖 Guide", "guide"), Markup.button.callback("🖼️ Slideshow", "slides")],
  ];
}

function makeName(userId) {
  return `rayz-${userId}-${Date.now().toString(36)}`.slice(0, 48);
}

function randomPassword() {
  return "ByRayz-" + crypto.randomBytes(6).toString("base64url").replace(/[-_]/g, "A").slice(0, 10);
}

async function getApiForUser(userId) {
  const user = db.getUser(userId);
  if (!user?.token) throw new Error("Kamu belum menghubungkan Railway Token.");
  return new RailwayAPI(decrypt(user.token));
}

async function showHome(ctx) {
  await sendRich(
    ctx,
    "RAYZHOST VPS MANAGER",
    [
      "Personal Railway VPS Manager",
      "Deploy Ubuntu dan Debian ke akun Railway milikmu sendiri.",
      "Pilih menu di bawah untuk mulai."
    ],
    homeKeyboard()
  );
}

bot.start(showHome);
bot.command("menu", showHome);

bot.action("connect_token", async (ctx) => {
  await ctx.answerCbQuery();
  pending.set(ctx.from.id, { type: "token" });
  await sendRich(
    ctx,
    "CONNECT RAILWAY TOKEN",
    [
      "Kirim Railway Account API Token milikmu melalui chat pribadi ini.",
      "Token akan divalidasi dan disimpan dalam bentuk terenkripsi. Pesan token akan dihapus setelah diproses.",
      "Jangan gunakan Workspace Token atau Project Token untuk fitur ini."
    ],
    [[Markup.button.callback("Batal", "cancel")]]
  );
});

bot.action("cancel", async (ctx) => {
  pending.delete(ctx.from.id);
  await ctx.answerCbQuery("Dibatalkan");
  await sendRich(ctx, "DIBATALKAN", ["Tidak ada tindakan yang dilakukan."], homeKeyboard());
});

bot.on("text", async (ctx, next) => {
  const state = pending.get(ctx.from.id);
  if (!state) return next();
  if (state.type !== "token") return next();

  const token = ctx.message.text.trim();
  pending.delete(ctx.from.id);

  try {
    const api = new RailwayAPI(token);
    const me = await api.validateAccountToken();
    db.saveToken(ctx.from.id, encrypt(token), {
      name: me?.name || "Railway account",
      email: me?.email || "",
    });
    try { await ctx.deleteMessage(); } catch {}
    await sendRich(ctx, "TOKEN BERHASIL TERHUBUNG", [
      `Akun Railway: ${me?.name || "Terverifikasi"}`,
      "Token disimpan terenkripsi. Bot tidak akan menampilkan token kembali.",
      "Sekarang kamu bisa membuat VPS."
    ], homeKeyboard());
  } catch (err) {
    try { await ctx.deleteMessage(); } catch {}
    await sendRich(ctx, "TOKEN GAGAL DIVALIDASI", [
      "Railway tidak menerima token tersebut. Pastikan kamu memakai Account API Token yang benar.",
      `Detail: ${String(err.message).slice(0, 220)}`
    ], homeKeyboard());
  }
});

bot.action("create_menu", async (ctx) => {
  await ctx.answerCbQuery();
  const user = db.getUser(ctx.from.id);
  if (!user?.token) {
    return sendRich(ctx, "HUBUNGKAN RAILWAY DULU", ["Hubungkan Account API Token sebelum membuat VPS."], [
      [Markup.button.callback("🔑 Connect Token", "connect_token")]
    ]);
  }

  const rows = [
    [Markup.button.callback("🐧 Ubuntu 24.04 LTS", "os:ubuntu2404")],
    [Markup.button.callback("🐧 Ubuntu 22.04 LTS", "os:ubuntu2204")],
    [Markup.button.callback("🌀 Debian 12", "os:debian12")],
    [Markup.button.callback("⬅️ Kembali", "home")],
  ];
  await sendRich(ctx, "PILIH OPERATING SYSTEM", [
    "Pilih OS untuk VPS baru.",
    "Setiap VPS dibuat di akun Railway yang terhubung."
  ], rows);
});

bot.action(/^os:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const key = ctx.match[1];
  const os = OS_LIST[key];
  if (!os) return;
  if (!os.image || os.image.includes("YOUR_GITHUB_USERNAME")) {
    return sendRich(ctx, "IMAGE BELUM DIKONFIGURASI", [
      "Image OS belum diatur di file .env. Publish Docker images terlebih dahulu melalui GitHub Actions, lalu isi IMAGE_UBUNTU_2404, IMAGE_UBUNTU_2204, dan IMAGE_DEBIAN_12."
    ]);
  }
  await sendRich(ctx, "KONFIRMASI VPS", [
    `OS: ${os.label}`,
    "Username SSH: root",
    "Hostname: VpsRayz-nat",
    "Password: dibuat otomatis dengan format ByRayz-XXXXXXXX",
    "Pastikan akun Railway kamu memiliki resource dan izin deployment."
  ], [
    [Markup.button.callback("✅ Buat VPS", `create:${key}`)],
    [Markup.button.callback("⬅️ Pilih OS lagi", "create_menu")]
  ]);
});

bot.action(/^create:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery("Memulai deployment...");
  const key = ctx.match[1];
  const os = OS_LIST[key];
  if (!os?.image) return;
  const userId = ctx.from.id;

  const wait = await ctx.reply("⏳ Membuat project dan service di Railway. Mohon tunggu...");
  let createdProjectId = null;

  try {
    const api = await getApiForUser(userId);
    const password = randomPassword();
    const projectName = makeName(userId);
    const result = await api.createVps({
      projectName,
      serviceName: `vps-${key}`,
      image: os.image,
      password,
      hostname: "VpsRayz-nat",
    });
    createdProjectId = result.projectId;

    const record = {
      id: result.projectId,
      projectId: result.projectId,
      serviceId: result.serviceId,
      environmentId: result.environmentId,
      name: projectName,
      os: os.label,
      password,
      status: result.status || "DEPLOYING",
      createdAt: new Date().toISOString(),
    };
    db.addVps(userId, record);

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      wait.message_id,
      undefined,
      `✅ Project dan service berhasil dibuat.\n\nOS: ${os.label}\nStatus: ${record.status}\n\nLangkah berikutnya: aktifkan TCP Proxy port 22 pada Settings → Networking service Railway.`
    );
    await sendRich(ctx, "VPS DIBUAT", [
      `OS: ${os.label}`,
      `Project: ${projectName}`,
      "Username: root",
      "Hostname: VpsRayz-nat",
      `Password: ${password}`,
      "PENTING: simpan password ini sekarang. Bot hanya menyimpannya dalam database lokal bot.",
      "TCP Proxy port 22 belum dibuat otomatis; aktifkan dari Settings → Networking pada service Railway."
    ], [
      [Markup.button.callback("🖥️ My VPS", "my_vps")],
      [Markup.button.callback("🏠 Menu", "home")]
    ]);
  } catch (err) {
    console.error("[CREATE VPS]", err.message);
    try {
      await ctx.telegram.editMessageText(ctx.chat.id, wait.message_id, undefined,
        `❌ Gagal membuat VPS.\n${String(err.message).slice(0, 700)}`
      );
    } catch {}
    if (createdProjectId) console.error("Project created before failure:", createdProjectId);
  }
});

bot.action("my_vps", async (ctx) => {
  await ctx.answerCbQuery();
  const list = db.getVps(ctx.from.id);
  if (!list.length) {
    return sendRich(ctx, "MY VPS", ["Belum ada VPS yang dibuat dari bot ini."], homeKeyboard());
  }

  const keyboard = list.slice(-10).reverse().map((v, i) => [
    Markup.button.callback(`${v.os} • ${v.status || "UNKNOWN"}`, `vps:${v.projectId}`)
  ]);
  keyboard.push([Markup.button.callback("⬅️ Menu", "home")]);
  await sendRich(ctx, "MY VPS", [
    `Total VPS tersimpan: ${list.length}`,
    "Pilih VPS untuk melihat detail, restart, atau menghapusnya."
  ], keyboard);
});

bot.action(/^vps:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const projectId = ctx.match[1];
  const vps = db.getVps(ctx.from.id).find(v => v.projectId === projectId);
  if (!vps) return sendRich(ctx, "VPS TIDAK DITEMUKAN", ["Data VPS tidak ditemukan."]);
  await sendRich(ctx, "DETAIL VPS", [
    `OS: ${vps.os}`,
    `Project: ${vps.name}`,
    `Status tersimpan: ${vps.status}`,
    `Hostname: VpsRayz-nat`,
    `Username: root`,
    `Password: ${vps.password}`,
    "TCP Proxy port 22 perlu diaktifkan di Railway jika belum aktif."
  ], [
    [Markup.button.callback("🔄 Restart", `restart:${vps.projectId}`)],
    [Markup.button.callback("🗑️ Delete VPS", `delete:${vps.projectId}`)],
    [Markup.button.callback("⬅️ My VPS", "my_vps")]
  ]);
});

bot.action(/^restart:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery("Mengirim perintah restart...");
  const vps = db.getVps(ctx.from.id).find(v => v.projectId === ctx.match[1]);
  if (!vps) return sendRich(ctx, "VPS TIDAK DITEMUKAN", ["Data VPS tidak ditemukan."]);
  try {
    const api = await getApiForUser(ctx.from.id);
    await api.restartService(vps.serviceId, vps.environmentId);
    db.updateVps(ctx.from.id, vps.projectId, { status: "RESTARTING" });
    await sendRich(ctx, "RESTART DIMINTA", ["Railway menerima permintaan redeploy/restart service."]);
  } catch (err) {
    await sendRich(ctx, "RESTART GAGAL", [String(err.message).slice(0, 400)]);
  }
});

bot.action(/^delete:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const projectId = ctx.match[1];
  await sendRich(ctx, "KONFIRMASI HAPUS", [
    "Menghapus project Railway akan menghapus service dan deployment di dalamnya. Tindakan ini tidak dapat dibatalkan."
  ], [
    [Markup.button.callback("⚠️ Ya, hapus project", `delete_yes:${projectId}`)],
    [Markup.button.callback("Batal", `vps:${projectId}`)]
  ]);
});

bot.action(/^delete_yes:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery("Menghapus project...");
  const projectId = ctx.match[1];
  const vps = db.getVps(ctx.from.id).find(v => v.projectId === projectId);
  if (!vps) return sendRich(ctx, "VPS TIDAK DITEMUKAN", ["Data VPS tidak ditemukan."]);
  try {
    const api = await getApiForUser(ctx.from.id);
    await api.deleteProject(projectId);
    db.removeVps(ctx.from.id, projectId);
    await sendRich(ctx, "PROJECT DIHAPUS", ["Project Railway dan VPS terkait sudah diminta untuk dihapus."], homeKeyboard());
  } catch (err) {
    await sendRich(ctx, "GAGAL MENGHAPUS", [String(err.message).slice(0, 400)]);
  }
});

bot.action("guide", async (ctx) => {
  await ctx.answerCbQuery();
  await sendRich(ctx, "PANDUAN SSH", [
    "1. Buat VPS dan tunggu deployment aktif.",
    "2. Buka project Railway → service → Settings → Networking.",
    "3. Buat TCP Proxy untuk internal port 22.",
    "4. Hubungkan menggunakan alamat dan port yang diberikan Railway.",
    "Perintah: ssh root@HOST -p PORT",
    "Password root ditampilkan bot setelah proses pembuatan."
  ], homeKeyboard());
});

const slides = [
  ["RAYZHOST • VPS MANAGER", "Kelola VPS dari Telegram dengan akun Railway milikmu sendiri."],
  ["MULTI OPERATING SYSTEM", "Ubuntu 24.04 LTS • Ubuntu 22.04 LTS • Debian 12."],
  ["ROOT SSH ACCESS", "Login root dengan password acak ByRayz-. Aktifkan TCP Proxy port 22 di Railway."]
];

async function showSlide(ctx, index) {
  const i = (index + slides.length) % slides.length;
  slideIndex.set(ctx.from.id, i);
  const [title, body] = slides[i];
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback("⬅️ Previous", "slide_prev"), Markup.button.callback("Next ➡️", "slide_next")],
    [Markup.button.callback("🏠 Menu", "home")]
  ]);
  const imagePath = path.join(__dirname, "assets", `slide${i + 1}.png`);
  await ctx.replyWithPhoto(
    { source: imagePath },
    { caption: `${title}\\n${body}\\nSlide ${i + 1}/${slides.length}`, reply_markup: keyboard.reply_markup }
  );
}

bot.action("slides", async (ctx) => {
  await ctx.answerCbQuery();
  await showSlide(ctx, 0);
});
bot.action("slide_next", async (ctx) => {
  await ctx.answerCbQuery();
  await showSlide(ctx, (slideIndex.get(ctx.from.id) || 0) + 1);
});
bot.action("slide_prev", async (ctx) => {
  await ctx.answerCbQuery();
  await showSlide(ctx, (slideIndex.get(ctx.from.id) || 0) - 1);
});
bot.action("home", async (ctx) => {
  await ctx.answerCbQuery();
  await showHome(ctx);
});

bot.catch((err) => console.error("[BOT ERROR]", err));
bot.launch().then(() => console.log("[RayzHost] bot started"));
process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
