# OLED Night Chrome Theme

**[Download oled-night-theme.zip](https://github.com/bc1224/oled-night/releases/latest/download/oled-night-theme.zip)**

A companion Chrome theme with a true-black tab strip, inactive tabs and new-tab page. The active tab and toolbar use subtle charcoal (#303036) so the active tab stays visible, and tab titles are bright. The OLED Night extension recolors websites, but no extension can change Chrome's own window. A theme can, so the two are made to be used together.

**Install:** download `oled-night-theme.zip` from the [latest release](https://github.com/bc1224/oled-night/releases/latest), unzip it into a folder you'll keep, open `chrome://extensions`, turn on Developer mode, and click **Load unpacked** on that folder. To go back to the default look, open Chrome **Settings → Appearance → Theme** and choose **Reset to default**.

Chrome ignores themes on a few surfaces it draws with the operating system, such as some menus, dialogs and incognito windows.

## Tab separation (1.0.5)
Chrome paints the active tab in the toolbar color and draws tab dividers in that color too, and themes cannot set either line on its own. With a black toolbar on a black tab strip, the active tab and the dividers would disappear. So the toolbar and active tab are #303036 while the frame and inactive tabs stay #000, in both horizontal and vertical tabs.

Version 1.0.4 tried a black toolbar with dark gray (#222228) inactive tabs instead. Rows of gray tabs were harder to read, so 1.0.5 returns to the 1.0.3 colors and keeps the brighter inactive tab titles.
