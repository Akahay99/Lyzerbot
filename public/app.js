async function analyzeRepo(event) {
  event.preventDefault();

  const repoUrl = document.querySelector('input[name="repoUrl"]').value;

  const res = await fetch("/analyze-repo", {
    method: "POST",

    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },

    body: new URLSearchParams({
      repoUrl,
    }),
  });

  const html = await res.text();

  document.open();
  document.write(html);
  document.close();
}
