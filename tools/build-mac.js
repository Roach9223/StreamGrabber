'use strict';
// Builds the Mac app and its disk image. Runs on a Mac only: an Apple
// Silicon binary has to be signed, and codesign and hdiutil ship with macOS.
//   node tools/build-mac.js                 the arch of this Mac
//   node tools/build-mac.js --arch x64      an Intel build from an Apple Silicon Mac
//   node tools/build-mac.js --skip-betting  keep the Betting page already in public/betting
// Leaves dist/mac-<arch>/StreamGrabber.app and dist/StreamGrabber-mac-<name>.dmg.
//
// The signature is ad hoc, not an Apple Developer ID, so the first launch of
// a downloaded copy needs Open Anyway in System Settings (see the README).

const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

if (process.platform !== 'darwin') { console.error('build-mac.js runs on a Mac. The release workflow builds it on GitHub.'); process.exit(1); }

const ROOT = path.join(__dirname, '..');
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const arch = arg('--arch') || process.arch;
if (!['arm64', 'x64'].includes(arch)) { console.error('--arch is arm64 or x64'); process.exit(1); }
const dist = arg('--out') ? path.resolve(arg('--out')) : path.join(ROOT, 'dist');
const stage = path.join(dist, `mac-${arch}`);
const app = path.join(stage, 'StreamGrabber.app');
const bin = path.join(app, 'Contents', 'MacOS', 'StreamGrabber');
const dmg = path.join(dist, `StreamGrabber-mac-${arch === 'arm64' ? 'apple-silicon' : 'intel'}.dmg`);
const pkgCli = path.join(ROOT, 'node_modules', '@yao-pkg', 'pkg', 'lib-es5', 'bin.js');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });

// LSUIElement: the app is a local server whose window is a browser window, so
// it takes no Dock icon of its own. Without it the Dock icon bounces forever.
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>StreamGrabber</string>
  <key>CFBundleDisplayName</key><string>StreamGrabber</string>
  <key>CFBundleIdentifier</key><string>com.odinofficial.streamgrabber</string>
  <key>CFBundleExecutable</key><string>StreamGrabber</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleShortVersionString</key><string>${pkgJson.version}</string>
  <key>CFBundleVersion</key><string>${pkgJson.version}</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>StreamGrabber looks for your TV on your home network and sends it the stream when you cast.</string>
  <key>NSHumanReadableCopyright</key><string>MIT, ${new Date().getFullYear()}</string>
</dict>
</plist>
`;

if (!process.argv.includes('--skip-betting')) {
  // The Betting page is a Vite app; build it into public/betting first so pkg bundles it.
  console.log('betting: bun run build');
  run('bun', ['run', 'build'], { cwd: path.join(ROOT, 'betting') });
}

fs.rmSync(stage, { recursive: true, force: true });
fs.rmSync(dmg, { force: true });
fs.mkdirSync(path.dirname(bin), { recursive: true });
fs.mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });

// Same flags as the Windows build, and for the same reason: no bytecode, or
// every function the resolver runs inside a page arrives there empty.
console.log(`pkg: bundling for macos-${arch}`);
run(process.execPath, [pkgCli, '.', '--targets', `node22-macos-${arch}`, '--output', bin, '--compress', 'GZip', '--no-bytecode', '--public', '--public-packages', '*'], { cwd: ROOT });

fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), plist);
fs.copyFileSync(path.join(ROOT, 'icon.icns'), path.join(app, 'Contents', 'Resources', 'icon.icns'));
fs.chmodSync(bin, 0o755);

console.log('codesign: ad hoc');
run('codesign', ['--force', '--deep', '--sign', '-', app]);
run('codesign', ['--verify', '--deep', '--strict', app]);

// The disk image holds the app and a shortcut to Applications to drag it onto.
const vol = path.join(dist, `dmg-${arch}`);
fs.rmSync(vol, { recursive: true, force: true });
fs.mkdirSync(vol, { recursive: true });
run('cp', ['-R', app, vol]);
fs.symlinkSync('/Applications', path.join(vol, 'Applications'));
console.log('hdiutil: writing the disk image');
// hdiutil now and then reports "Resource busy" on a build machine; a second go clears it.
for (let attempt = 1; ; attempt++) {
  try { run('hdiutil', ['create', '-volname', 'StreamGrabber', '-srcfolder', vol, '-ov', '-format', 'UDZO', dmg]); break; }
  catch (e) { if (attempt === 3) throw e; console.log('hdiutil failed, trying again'); execFileSync('sleep', ['3']); }
}
fs.rmSync(vol, { recursive: true, force: true });

const mb = (fs.statSync(dmg).size / 1048576).toFixed(1);
console.log(`done: ${dmg} (${mb} MB), app in ${app}`);
