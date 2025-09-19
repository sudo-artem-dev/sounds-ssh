const { Client } = require("ssh2");
const express = require("express");
const path = require("path");
const fs = require("fs");
const { exec } = require("child_process");

const app = express();
app.use(express.static(path.join(__dirname)));
app.use(express.json());

const salles = JSON.parse(fs.readFileSync("salles.json"));

app.post("/play", (req, res) => {
  const { salleIp, sonUrl, volume } = req.body;
  const salle = salles.find(s => s.adresse_ip === salleIp);
  if (!salle) return res.status(404).json({ error: "Salle non trouvée" });

  // Volume en %
  const volumePercent = Math.min(Math.max(volume, 0), 100);

  if (salleIp === "127.0.0.1" || salleIp === "localhost") {
    // On ajoute `&` pour exécuter mpg123 en arrière-plan
    const localFile = "temp_" + Date.now() + ".mp3";
    const cmd = `
      wget -q -O ${localFile} "${sonUrl}" && \
      amixer sset Master ${volumePercent}% && \
      mpg123 -q ${localFile} & 
    `;
    console.log(`▶️ Lecture locale simultanée : ${sonUrl} avec volume ${volumePercent}%`);
  
    exec(cmd, (err) => {
      if (err) {
        console.error("Erreur locale:", err);
        return res.status(500).json({ error: "Erreur locale mpg123/amixer" });
      }
      res.json({ success: true, message: "Son lancé en local" });
    });
  } else {
    // Mode SSH
    const conn = new Client();
    conn.on("ready", () => {
      console.log(`✅ Connecté à ${salle.nom}`);
      const remoteFile = "temp_" + Date.now() + ".mp3";
      const cmd = `
        wget -q -O ${remoteFile} "${sonUrl}" && \
        amixer sset Master ${volumePercent}% && \
        mpg123 -q ${remoteFile} & 
      `;
      conn.exec(cmd, (err, stream) => {
        if (err) {
          res.status(500).json({ error: "Erreur SSH exec" });
          conn.end();
          return;
        }
        stream.on("close", () => {
          console.log(`▶️ Son lancé dans ${salle.nom} à ${volumePercent}%`);
          res.json({ success: true, message: `Son lancé dans ${salle.nom} à ${volumePercent}%` });
          conn.end();
        });
      });
    }).connect({
      host: salle.adresse_ip,
      port: 22,
      username: salle.utilisateur,
      password: salle.mot_de_passe
    });
  }  
});

app.listen(3001, "0.0.0.0", () => {
  console.log("🎶 Soundboard dispo sur http://0.0.0.0:3001/");
});
