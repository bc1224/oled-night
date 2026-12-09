# OLED Night Chrome Theme

**[Download oled-night-theme.zip](https://github.com/bc1224/oled-night/releases/latest/download/oled-night-theme.zip)**

A companion Chrome theme with a true-black toolbar, address bar, tab strip and new-tab page. Inactive tabs are dark gray (#222228) with bright titles, so every tab stays easy to see in both horizontal and vertical tabs. The OLED Night extension recolors websites, but no extension can change Chrome's own window. A theme can, so the two are made to be used together.

**Install:** download `oled-night-theme.zip` from the [latest release](https://github.com/bc1224/oled-night/releases/latest), unzip it into a folder you'll keep, open `chrome://extensions`, turn on Developer mode, and click **Load unpacked** on that folder. To go back to the default look, open Chrome **Settings → Appearance → Theme** and choose **Reset to default**.

Chrome ignores themes on a few surfaces it draws with the operating system, such as some menus, dialogs and incognito windows.

## Tab separation (1.0.4)
Chrome paints the active tab in the toolbar color and draws tab dividers in that color too, and themes cannot set either line on its own. With a black toolbar on a black tab strip, the active tab and the dividers would disappear. So the toolbar, active tab and tab strip are #000 and inactive tabs are #222228. In horizontal tabs the black active tab joins the toolbar and the other tabs show as gray shapes. In vertical tabs the inactive tabs are gray rows and the active tab is the black row with the close button.

Versions 1.0.2 and 1.0.3 used a charcoal toolbar (#202024, then #303036) to make the tab edges visible instead.
