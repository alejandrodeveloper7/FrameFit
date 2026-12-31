FrameFit {{VERSION}} - portable
==========================

Unzip the folder and run FrameFit.exe. No install needed.
Settings are stored in "FrameFit_data" next to the exe (when the folder is writable).

To update without losing your settings: close FrameFit and put the new FrameFit.exe in the place of the old one.
Leave "FrameFit_data" where it is.

Connections: once a day at most, FrameFit asks GitHub whether there is a new version. It sends nothing about you or
your captures, and you can turn it off in Settings. There are no other connections.

First launch: Windows SmartScreen may say "Windows protected your PC" because the
exe isn't digitally signed. Click "More info" > "Run anyway".

Requires Microsoft Edge WebView2 Runtime (already included in Windows 11). If the app
doesn't open, install it from: https://developer.microsoft.com/microsoft-edge/webview2/

How to use
1. Frame: type the size in pixels. Drag the frame by its border, or use the arrow keys (Shift: 10 pixels).
2. Windows: click a window in the list and press "Fit to frame". The small buttons place it in a half or a quarter.
   "Inside only" leaves the title bar out: the game or the page gets the exact size.
3. Capture: press the button, or Ctrl+Shift+F9 from any app (click the shortcut to change it). The PNG goes to Pictures\FrameFit and to the clipboard.

Background: "Screen" keeps what is behind, "Transparent" cuts out the fitted windows, "Color" puts a plain color.

License
Free to use, also at work. Selling FrameFit is not allowed (MIT License with the Commons Clause, LICENSE.txt).
The libraries built into it are listed in THIRD-PARTY-NOTICES.txt.
