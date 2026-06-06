const fs = require("fs");
const path = require("path");

function updateEnvVars(updates) {
  const envPath = path.join(__dirname, "../.env");
  let content = fs.readFileSync(envPath, "utf8");

  for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${key}=${value}`);
    } else {
      content += `\n${key}=${value}`;
    }
  }

  fs.writeFileSync(envPath, content);
}

module.exports = { updateEnvVars };
