const net = require("net");
const { execSync } = require("child_process");

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.end();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function main() {
  const hardhatRunning = await isPortOpen(8545);

  if (!hardhatRunning) {
    console.error("Hardhat node no esta corriendo en :8545");
    console.error("En otra terminal ejecuta: npm run node:local");
    process.exit(1);
  }

  console.log("Nodo Hardhat activo en :8545");
  console.log("Desplegando contrato...\n");

  execSync("npm run deploy:local", { stdio: "inherit" });

  console.log("\nSetup local completado.");
  console.log("Reinicia la API: npm run dev");
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
