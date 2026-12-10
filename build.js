const fs = require("fs");
const path = require("path");
const uglifyjs = require("uglify-js");

let css = "";
let js = "";

function handleFolder(folderPath, excludingFileName) {
  // 读取文件夹中的所有文件和子文件夹
  fs.readdirSync(folderPath).forEach((item) => {
    const itemPath = path.join(folderPath, item);
    if (path.resolve(itemPath) === path.join(__dirname, "src", "server")) return;
    if (fs.statSync(itemPath).isDirectory()) {
      handleFolder(itemPath, excludingFileName);
    } else {
      if (item !== excludingFileName) {
      if (item.endsWith(".css")) css += fs.readFileSync(itemPath, "utf8") + "\r\n";
      if (item.endsWith(".js")) js += fs.readFileSync(itemPath, "utf8") + "\r\n";
      }
    }
  });
}

function generateVersion() {
  let version = fs.readFileSync("./src/packages/Update/Update.js", "utf8");
  version = version.match(/var curVersion = "(.*?)"/)[1];
  fs.writeFileSync("./dist/douyuex_version.txt", version);
}

function treeShakeOnce(code) {
  return uglifyjs.minify(code, {
    toplevel: true,
    compress: {
      toplevel: true,
      unused: true,
      dead_code: true,
      side_effects: false,
      passes: 1,
      collapse_vars: false,
      reduce_vars: false,
      conditionals: false,
      comparisons: false,
      evaluate: false,
      booleans: false,
      typeofs: false,
      loops: false,
      if_return: false,
      inline: false,
      join_vars: false,
      sequences: false,
      properties: false,
      switches: false,
      hoist_props: false,
    },
    mangle: false,
    output: {
      beautify: true,
      comments: false,
    },
  });
}

function treeShake(code) {
  const originalSize = Buffer.byteLength(code);
  console.log(`[Tree Shake] 原始大小: ${originalSize} 字节`);

  let current = code;
  let round = 0;
  while (true) {
    round++;
    const result = treeShakeOnce(current);
    if (result.error) {
      console.error(`[Tree Shake] 第 ${round} 轮错误:`, result.error);
      return current;
    }
    const prevSize = Buffer.byteLength(current);
    const newSize = Buffer.byteLength(result.code);
    const diff = prevSize - newSize;
    console.log(`[Tree Shake] 第 ${round} 轮: ${prevSize} -> ${newSize} 字节, 减少 ${diff} 字节`);
    if (diff <= 0) break;
    current = result.code;
  }

  const finalSize = Buffer.byteLength(current);
  const totalSaved = originalSize - finalSize;
  const savedPercent = ((totalSaved / originalSize) * 100).toFixed(1);
  console.log(`[Tree Shake] 完成! 共 ${round} 轮, 减少 ${totalSaved} 字节 (${savedPercent}%)`);
  return current;
}

function extractHeader(code) {
  const endTag = "// ==/UserScript==";
  const idx = code.indexOf(endTag);
  if (idx === -1) return { header: "", body: code };
  const splitPos = idx + endTag.length;
  return {
    header: code.substring(0, splitPos) + "\r\n",
    body: code.substring(splitPos),
  };
}

function build() {
  generateVersion();
  handleFolder("./src", "main.js");
  for (const [token, file] of Object.entries({
    __DOUYUEX_SUPER_ROCKET_WEBP__: "super-rocket.webp",
    __DOUYUEX_LOOK_ATLAS__: "look-atlas.webp",
    __DOUYUEX_GUIDE_DRESS__: "guide-dressing.webp",
    __DOUYUEX_GUIDE_OVERVIEW_WEBP__: "guide-overview.webp",
    __DOUYUEX_GUIDE_STANDS_WEBP__: "guide-stands.webp",
    __DOUYUEX_OH_LOW__: "oh-low.wav",
    __DOUYUEX_OH_HIGH__: "oh-high.wav",
    __DOUYUEX_OH_MALE_01__: "oh-male-01.mp3",
    __DOUYUEX_OH_MALE_02__: "oh-male-02.mp3",
    __DOUYUEX_OH_MALE_03__: "oh-male-03.mp3",
  })) {
    const asset = fs.readFileSync(path.join(__dirname, "src/packages/Arena/assets", file));
    js = js.replace(token, asset.toString("base64"));
  }
  js = js.replace("__DOUYUEX_VENUE_FACTORY__", () => require("./src/server/venue.cjs").toString());
  css = css.replace(/\r\n/g, "");
  let template = fs.readFileSync("./src/main.js", "utf8");
  template = template.replace("/*编译器标记 勿删*/", () => css).replace("// 编译器标记 勿删", () => js);

  if (!fs.existsSync("./dist")) fs.mkdirSync("./dist");

  const { header, body } = extractHeader(template);
  const shakenBody = treeShake(body);
  const audioNotices = ["ArenaVoices-NOTICE.txt", "AISHELL-3-LICENSE.txt"].map(file =>
    fs.readFileSync(path.join(__dirname, "src/packages/Arena/assets", file), "utf8").trim()
  ).join("\n\n");
  const scriptHeader = header + "\n/*\n" + audioNotices + "\n*/\n";

  fs.writeFileSync("./dist/douyuex.js", scriptHeader + shakenBody);

  const result = uglifyjs.minify(shakenBody, { toplevel: true });
  fs.writeFileSync("./dist/douyuex.user.js", scriptHeader + result.code);
}

build();
