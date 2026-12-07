
const picker = document.getElementById("ipaPicker");
const appList = document.getElementById("appList");

let databasePromise = null;

const status = document.createElement("p");

status.style.cssText =
  "color:#55a5ff;font-size:13px;margin:12px 0;overflow-wrap:anywhere;";

picker.insertAdjacentElement("afterend", status);

// STATUS DISPLAY

function showStatus(message, error = false) {
  status.textContent = message;
  status.style.color = error ? "#ff7180" : "#55a5ff";
}

// DATABASE CONNECTION

function getDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {

    if (!window.indexedDB) {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }

    let request;

    try {
      request = window.indexedDB.open("MultiStoreDB", 2);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = event => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains("apps")) {
        db.createObjectStore("apps", {
          keyPath: "id"
        });
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onclose = () => {
        databasePromise = null;
      };

      resolve(db);
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Database failed to open.")
      );
    };

    request.onblocked = () => {
      reject(new Error("Database opening blocked."));
    };

  }).catch(error => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

// SAVE IPA

async function saveApp(app) {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      "apps",
      "readwrite"
    );

    transaction.objectStore("apps").put(app);

    transaction.oncomplete = resolve;

    transaction.onerror = () => {
      reject(transaction.error);
    };

    transaction.onabort = () => {
      reject(transaction.error);
    };
  });
}

// GET IPA LIBRARY

async function getApps() {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      "apps",
      "readonly"
    );

    const request = transaction
      .objectStore("apps")
      .getAll();

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// DELETE IPA

async function deleteApp(id) {
  const db = await getDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      "apps",
      "readwrite"
    );

    transaction.objectStore("apps").delete(id);

    transaction.oncomplete = resolve;

    transaction.onerror = () => {
      reject(transaction.error);
    };
  });
}

// FORMAT FILE SIZE

function formatSize(bytes) {
  return (bytes / 1048576).toFixed(1) + " MB";
}

// DISPLAY APP LIBRARY

async function loadApps() {
  const apps = await getApps();

  document.getElementById("ipaCount").textContent =
    apps.length;

  // Native installation count will be added later.
  document.getElementById("appCount").textContent = "0";

  if (apps.length === 0) {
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
    icon.textContent = "📦";

    const info = document.createElement("div");
    info.className = "app-info";

    const title = document.createElement("strong");
    title.textContent = app.name;

    const details = document.createElement("span");
    details.textContent = formatSize(app.size);

    info.append(title, details);

    const remove = document.createElement("button");
    remove.className = "remove-button";
    remove.textContent = "×";

    remove.onclick = async () => {
      try {
        await deleteApp(app.id);
        await loadApps();
        showStatus("App removed successfully.");
      } catch (error) {
        showStatus(error.message, true);
      }
    };

    item.append(icon, info, remove);
    appList.appendChild(item);

  });
}

// IPA IMPORT

picker.addEventListener("change", async event => {

  const files = Array.from(
    event.target.files || []
  );

  if (!files.length) {
    showStatus("No file selected.", true);
    return;
  }

  for (const file of files) {

    try {

      if (!file.name.toLowerCase().endsWith(".ipa")) {
        throw new Error("Please select an IPA file.");
      }

      if (!file.size) {
        throw new Error("The selected file is empty.");
      }

      showStatus("Importing " + file.name + "...");

      const app = {
        id: crypto.randomUUID
          ? crypto.randomUUID()
          : Date.now().toString() + Math.random(),

        name: file.name.replace(/\.ipa$/i, ""),
        filename: file.name,
        size: file.size,
        file: file,
        dateAdded: Date.now()
      };

      await saveApp(app);
      await loadApps();

      showStatus(
        "Successfully imported " + file.name
      );

    } catch (error) {

      console.error("MultiStore import error:", error);

      showStatus(
        "Import failed: " + error.message,
        true
      );

    }
  }

  picker.value = "";

});

// INITIALISE AND TEST STORAGE

async function initialise() {

  showStatus("Checking storage capabilities...");

  showStatus(
    "IndexedDB available: " + !!window.indexedDB
  );

  try {

    await getDatabase();
    await loadApps();

    showStatus("Database ready!");

  } catch (error) {

    console.error("MultiStore storage error:", error);

    showStatus(
      "Storage unavailable: " + error.message,
      true
    );

  }
}

initialise();
