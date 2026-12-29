// Paraclet: the login page, when the web UI has a password.
document.addEventListener("DOMContentLoaded", () => {
  if (new URLSearchParams(location.search).has("wrong")) document.getElementById("login-wrong").hidden = false;
  document.getElementById("password").focus();
});
