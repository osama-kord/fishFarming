return await (async () => {
  const lo = await fetch("/api/logout", { method: "POST", credentials: "include" });
  return { logout: lo.status };
})()
