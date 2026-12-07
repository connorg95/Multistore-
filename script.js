
const picker = document.getElementById("ipaPicker");
const appList = document.getElementById("appList");

let databasePromise = null;
let plistParserPromise = null;

const status = document.createElement("p");
status.style.cssText =
  "color:#55a5ff;font-size:13px;margin:12px 0;overflow-wrap:anywhere;";

picker.insertAdjacentElement("afterend", status);

function showStatus(message, error = false) {
  status.textContent = message;
  status.style.color = error ? "#ff7180" : "#55a5ff";
}

// DATABASE

function getDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open("MultiStoreDB", 2);

    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("apps")) {
        db.createObjectStore("apps", { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

async function saveApp(app) {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const tx = db.transaction("apps", "readwrite");
    tx.objectStore("apps").put(app);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getApps() {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const tx = db.transaction("apps", "readonly");
    const request = tx.objectStore("apps").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function deleteApp(id) {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const tx = db.transaction("apps", "readwrite");
    tx.objectStore("apps").delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

// LOAD PROPERTY LIST PARSER

async function getPlistParser() {
  if (!plistParserPromise) {
    plistParserPromise = import(
      "https://esm.sh/plist@5.1.2"
    ).then(module => module.parse);
  }

  return plistParserPromise;
}

// CONVERT ICON TO DATA URL

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(blob);
  });
}

// EXTRACT IPA METADATA

async function inspectIPA(file) {
  if (!window.JSZip) {
    throw new Error("ZIP extraction library did not load.");
  }

  showStatus("Opening IPA archive...");

  const zip = await JSZip.loadAsync(file);

  const infoPath = Object.keys(zip.files).find(path =>
    /^Payload\/[^/]+\.app\/Info\.plist$/i.test(path)
  );

  if (!infoPath) {
    throw new Error("No application Info.plist found.");
  }

  showStatus("Reading application information...");

  const plistFile = zip.file(infoPath);
  const plistBytes = await plistFile.async("uint8array");

  const parsePlist = await getPlistParser();
  const info = parsePlist(plistBytes);

  if (!info || typeof info !== "object") {
    throw new Error("Invalid application Info.plist.");
  }

  const appName =
    info.CFBundleDisplayName ||
    info.CFBundleName ||
    file.name.replace(/\.ipa$/i, "");

  const bundleID = info.CFBundleIdentifier || "Unknown";
  const version = info.CFBundleShortVersionString || "Unknown";
  const build = info.CFBundleVersion || "Unknown";

  // FIND APPLICATION ICON

  const iconNames = [];

  const primaryIcon =
    info.CFBundleIcons?.CFBundlePrimaryIcon;

  if (primaryIcon?.CFBundleIconFiles) {
    iconNames.push(...primaryIcon.CFBundleIconFiles);
  }

  if (info.CFBundleIconFiles) {
    iconNames.push(...info.CFBundleIconFiles);
  }

  const appFolder = infoPath.replace(/Info\.plist$/i, "");

  const pngFiles = Object.keys(zip.files).filter(path =>
    path.startsWith(appFolder) &&
    /\.png$/i.test(path) &&
    !zip.files[path].dir
  );

  let iconPath = null;

  for (const iconName of iconNames) {
    const matches = pngFiles.filter(path => {
      const filename = path.split("/").pop();
      return filename === iconName + ".png" ||
        filename.startsWith(iconName + "@");
    });

    if (matches.length) {
      iconPath = matches.sort((a, b) =>
        b.length - a.length
      )[0];
      break;
    }
  }

  if (!iconPath) {
    iconPath = pngFiles.find(path =>
      /AppIcon.*\.png$/i.test(path)
    ) || null;
  }

  let iconData = null;

  if (iconPath) {
    const iconBlob = await zip.file(iconPath).async("blob");

    if (iconBlob.size < 2 * 1024 * 1024) {
      iconData = await blobToDataURL(iconBlob);
    }
  }

  return {
    name: appName,
    bundleID,
    version,
    build,
    iconData
  };
}

// DISPLAY LIBRARY

async function loadApps() {
  const apps = await getApps();

  document.getElementById("ipaCount").textContent =
    apps.length;

  document.getElementById("appCount").textContent = "0";

  if (!apps.length) {
    appList.className = "empty";
    appList.innerHTML = `
      <div class="empty-icon">＋</div>
      <h3>No apps yet</h3>
      <p>Import an IPA to start building your library.</p>
    `;
    return;
  }

  appList.className = "app-items";
  appList.innerHTML = "";

  apps.forEach(app => {
    const item = document.createElement("div");
    item.className = "app-card";

    const icon = document.createElement("div");
    icon.className = "app-icon";

    if (app.iconData) {
      const image = document.createElement("img");
      image.src = app.iconData;
      image.alt = app.name + " icon";
      image.style.cssText =
        "width:100%;height:100%;object-fit:contain;border-radius:13px;";
      icon.appendChild(image);
    } else {
      icon.textContent = "📦";
    }

    const info = document.createElement("div");
    info.className = "app-info";

    const title = document.createElement("strong");
    title.textContent = app.name;

    const details = document.createElement("span");
    details.textContent =
      "Version " + app.version + " · " +
      (app.size / 1048576).toFixed(1) + " MB";

    const bundle = document.createElement("span");
    bundle.textContent = app.bundleID;

    info.append(title, details, bundle);

    const remove = document.createElement("button");
    remove.className = "remove-button";
    remove.textContent = "×";

    remove.onclick = async () => {
      if (confirm("Remove " + app.name + "?")) {
        await deleteApp(app.id);
        await loadApps();
        showStatus("App removed.");
      }
    };

    item.append(icon, info, remove);
    appList.appendChild(item);
  });
}

// IMPORT IPA

picker.addEventListener("change", async event => {
  const files = Array.from(event.target.files || []);

  for (const file of files) {
    try {
      if (!file.name.toLowerCase().endsWith(".ipa")) {
        throw new Error("Please select an IPA file.");
      }

      showStatus("Inspecting " + file.name + "...");

      const metadata = await inspectIPA(file);

      showStatus("Saving " + metadata.name + "...");

      await saveApp({
        id: crypto.randomUUID(),
        filename: file.name,
        size: file.size,
        file,
        dateAdded: Date.now(),
        name: metadata.name,
        bundleID: metadata.bundleID,
        version: metadata.version,
        build: metadata.build,
        iconData: metadata.iconData
      });

      await loadApps();

      showStatus(
        "Successfully imported " + metadata.name
      );

    } catch (error) {
      console.error("IPA extraction error:", error);
      showStatus("Import failed: " + error.message, true);
    }
  }

  picker.value = "";
});

// STARTUP

async function initialise() {
  try {
    showStatus("Loading MultiStore...");
    await getDatabase();
    await loadApps();
    showStatus("MultiStore ready!");
  } catch (error) {
    showStatus("Storage error: " + error.message, true);
  }
}

initialise();
