function sendToggle() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const id = tabs[0]?.id;
    if (id) chrome.tabs.sendMessage(id, { __yt_red_overlay_cmd: "toggle" });
  });
}

chrome.commands.onCommand.addListener((cmd) => {
  if (cmd === "toggle-anaglyph") sendToggle();
});

chrome.action.onClicked.addListener(() => sendToggle());
