const express = require("express");
const path = require("path");
const multer = require("multer");
const axios = require("axios");
const pdfParse = require("pdf-parse");
require("dotenv").config();

const { GoogleGenAI } = require("@google/genai");

const app = express();


app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const upload = multer({ storage: multer.memoryStorage() });

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// ---------------- HOME ----------------
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "home.html"));
});

// ---------------- TEST ----------------
app.get("/test-ai", async (req, res) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: "Say hello in one sentence.",
    });

    res.send(response.text);
  } catch (err) {
    res.status(500).send("AI Error");
  }
});

// ---------------- RESUME ANALYSIS ----------------
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const data = await pdfParse(req.file.buffer);

    const aiResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `
Generate 10 interview questions from this resume.
Focus on skills, projects, and real experience.

Resume:
${data.text.slice(0, 10000)}
      `,
    });

    const questions = aiResponse.text.split("\n").filter((q) => q.trim());

    const html = `
<!DOCTYPE html>
<html>
<head>
<title>Resume Questions</title>
<style>
body{font-family:Arial;background:#f4f7fb;padding:40px;}
.container{max-width:900px;margin:auto;}
.card{background:white;padding:20px;margin:10px 0;border-radius:10px;}
h1{color:#00bcd4;}
</style>
</head>
<body>
<div class="container">
<h1>Resume Interview Questions</h1>

${questions.map((q) => `<div class="card">${q}</div>`).join("")}

<br>
<a href="/">Go Back</a>
</div>
</body>
</html>
    `;

    res.send(html);
  } catch (err) {
    console.log(err);
    res.send("Resume Error");
  }
});

// ---------------- REPO ANALYSIS (FIXED 🔥) ----------------
app.post("/analyze-repo", async (req, res) => {
  try {
    let repoUrl = req.body.repoUrl;

    if (!repoUrl) {
      return res.send("❌ No repo URL provided");
    }

    repoUrl = repoUrl.replace(".git", "").replace(/\/$/, "");
    const parts = repoUrl.split("/");

    const owner = parts[3];
    const repo = parts[4];

    if (!owner || !repo) {
      return res.send("❌ Invalid GitHub URL");
    }

    const headers = {
      "User-Agent": "lyzerbot",
    };

    const api = `https://api.github.com/repos/${owner}/${repo}/contents`;

    const rootRes = await axios.get(api, { headers });

    let allFiles = [];

    // ---------------- RECURSIVE COLLECT ----------------
    async function scan(dirUrl) {
      try {
        const res = await axios.get(dirUrl, { headers });

        for (let item of res.data) {
          if (item.type === "file") {
            allFiles.push(item);
          } else if (item.type === "dir") {
            await scan(item.url);
          }
        }
      } catch (err) {}
    }

    await scan(api);

    if (allFiles.length === 0) {
      return res.send(`
        <h2>❌ No files found in repository</h2>
        <a href="/">Go Back</a>
      `);
    }

    // ---------------- PRIORITY FILE PICK ----------------
    const priority = [
      "app.js",
      "index.js",
      "server.js",
      "main.js",
      "app.py",
      "main.py",
      "run.py",
    ];

    let targetFile =
      allFiles.find((f) => priority.includes(f.name)) ||
      allFiles.find((f) => f.name.endsWith(".js")) ||
      allFiles.find((f) => f.name.endsWith(".py")) ||
      allFiles[0];

    if (!targetFile?.download_url) {
      return res.send(`
        <h2>❌ No readable source file found</h2>
        <a href="/">Go Back</a>
      `);
    }

    const codeRes = await axios.get(targetFile.download_url);
    const code = codeRes.data;

    // ---------------- AI CALL ----------------
    const aiResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `
You are a senior software engineer interviewer.

Generate 10 interview questions based on this project.

Focus on:
- architecture
- design
- APIs
- scalability
- logic
- real-world usage

Return ONLY numbered questions.

Code:
${code.slice(0, 10000)}
      `,
    });

    const questions = (aiResponse.text || "")
      .split("\n")
      .map((q) => q.replace(/^\d+[\.)]\s*/, "").trim())
      .filter(Boolean);

    // ---------------- HTML RESPONSE ----------------
    return res.send(`
<!DOCTYPE html>
<html>
<head>
<title>Repo Analysis</title>
<style>
body{font-family:Arial;background:#f4f7fb;padding:40px;}
.container{max-width:900px;margin:auto;}
.card{background:white;padding:15px;margin:10px 0;border-radius:10px;}
h1{color:#00bcd4;}
</style>
</head>
<body>
<div class="container">

<h1>Repository: ${owner}/${repo}</h1>

${questions.map((q) => `<div class="card">${q}</div>`).join("")}

<br>
<a href="/">Go Back</a>

</div>
</body>
</html>
    `);
  } catch (err) {
    console.log("ERROR:", err?.response?.data || err.message);

    return res.send(`
      <h2>❌ Error analyzing repository</h2>
      <pre>${err?.response?.data?.message || err.message}</pre>
      <a href="/">Go Back</a>
    `);
  }
});
app.post("/linkedin", upload.single("linkedinFile"), async (req, res) => {
  try {
    if (!req.file) {
      return res.send("No file uploaded");
    }

    const data = await pdfParse(req.file.buffer);

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `
You are a senior technical interviewer.

Analyze this LinkedIn profile and generate exactly 10 interview questions.

Rules:
- Focus on skills, projects, technologies and experience.
- Ask realistic interview questions.
- Keep each question under 25 words.
- Do not mention personal information.
- Return only numbered questions.

Profile:
${data.text}
`,
    });

    const questions = response.text.split("\n").filter((q) => q.trim() !== "");

    const questionCards = questions
      .map(
        (q, i) => `
        <div class="question-card">
            <h3>Question ${i + 1}</h3>
            <p>${q}</p>
        </div>
      `,
      )
      .join("");

    res.send(`
<!DOCTYPE html>
<html>
<head>
<title>LinkedIn Analysis</title>

<style>
body{
    background:#f4f7fb;
    padding:40px;
    font-family:Arial;
}

.container{
    max-width:1000px;
    margin:auto;
}

.question-card{
    background:white;
    padding:20px;
    margin-bottom:15px;
    border-radius:12px;
    box-shadow:0 4px 12px rgba(0,0,0,0.08);
}

.back-btn{
    display:inline-block;
    margin-top:20px;
    padding:12px 20px;
    background:#00bcd4;
    color:white;
    text-decoration:none;
    border-radius:8px;
}
</style>
</head>

<body>

<div class="container">

<h1>🔗 LinkedIn Interview Questions</h1>

${questionCards}

<a href="/" class="back-btn">
Analyze Another Profile
</a>

</div>

</body>
</html>
`);
  } catch (err) {
    console.log(err);
    res.send("Error analyzing LinkedIn profile");
  }
});
// ---------------- START ----------------
app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});
