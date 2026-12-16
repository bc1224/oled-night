# OLED Night Chrome Theme

**[Download oled-night-theme.zip](https://github.com/bc1224/oled-night/releases/latest/download/oled-night-theme.zip)**

A companion Chrome theme with a true-black tab strip, inactive tabs and new-tab page. The toolbar, address bar and active tab are near-black (#101012), so the active tab stays visible. The OLED Night extension recolors websites, but no extension can change Chrome's own window. A theme can, so the two are made to be used together.

**Install:** download `oled-night-theme.zip` from the [latest release](https://github.com/bc1224/oled-night/releases/latest), unzip it into a folder you'll keep, open `chrome://extensions`, turn on Developer mode, and click **Load unpacked** on that folder. To go back to the default look, open Chrome **Settings → Appearance → Theme** and choose **Reset to default**.

Chrome ignores themes on a few surfaces it draws with the operating system, such as some menus, dialogs and incognito windows.

## Tab separation (1.0.5)
Chrome paints the active tab in the toolbar color and draws tab dividers in that color too, and themes cannot set either line on its own. With a pure black toolbar on a black tab strip, the active tab and the dividers disappear. So the toolbar and active tab are #101012, which reads as black, while the frame and inactive tabs stay #000, in both horizontal and vertical tabs.

Versions 1.0.2 and 1.0.3 used a visibly charcoal toolbar (#202024, then #303036), and 1.0.4 used a black toolbar with dark gray (#222228) inactive tabs. Both put too much gray in the window.
