# Changelog

## 0.6.124

- Fixed a Chrome issue where banners and photos could cover overlapping panels, captions and links. Shadows around floating notices stay transparent.
- Fixed a bright flash while Chrome loads pages with large background photos.
- Improved contrast for text on gradients, icons and sign-in codes. Fixed an error when sizing some SVG images.
- Reduced the work needed when you first move the pointer over a page with a large stylesheet.
- No new permissions. The separate Chrome theme stays at 1.0.5.

## 0.6.123

- Light sites in Chrome now go dark by inverting the page, and this is on by default. Photos, video, dark sections, logos and bright brand buttons keep their own colors. To go back, turn off **Invert light pages** in settings. Firefox, Soft Dark and sites that are already dark work as before.
- Pages load with less work from the extension. In our tests a long Wikipedia article needed about a third less and ESPN over half less, and scrolling long pages is smoother.
- Turning OLED Night off now puts open tabs back the way they were.
- Fixed the five open reports: content that loads late, chart labels, small icons, light corners on rounded boxes, and video with something on top of it.
- The test suites now also run with inverted pages, and hundreds of live sites were checked for text, images, icons and buttons.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.122

- Fields your browser fills in (email, name, address) stay readable instead of turning grey, on light and dark pages and over photos.
- Text over background images is readable again: images that never loaded are no longer treated as photos, repeating cover photos are recognized, and flat pale image strips turn dark.
- Main buttons keep a visible shape: light buttons on dark sections and photos stay light with dark labels, and buttons built from nested elements are recognized.
- The design audit now checks text over images, buttons that vanish, and browser-filled fields.

## 0.6.121

- Automatic waits to style distant cards in long feeds until they approach the screen, reducing work before the first paint.
- On more pages, switching Automatic on paints the visible area first and finishes the rest in smaller batches.
- Improved contrast for muted logos, dropdown arrows, live indicators and round search controls.
- Kept dark icons readable on bright buttons and layered artwork. Fixed pale repeating patterns behind light text.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.120

- Automatic keeps dark toolbar icons and menu arrows visible when a site already applies its own color filter.
- Improved contrast for icons on light buttons, linked logos, and groups of wordmarks. Colored artwork and white icons keep their original appearance in more cases.
- Fixed icons that went dark again when a page refreshed a link.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.119

- Filled and empty stars stay distinct in more rating widgets.
- Fixed hard-to-see logos and menu icons, including lettering inside home links and buttons that already adjust their own colors.
- Pages with large icon lists can start rendering sooner by deferring work on distant icons.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.118

- Dropdown menus show the site's own focus outline again when you click or tab into them.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.117

- Fixed wide white panels around dark forms on split pages. Columns that repeat the page background now blend into the black canvas.
- Text over an image now follows the background when the image fades away.
- Made small choice rings and dark icons beside labels easier to see. Embedded graphic buttons keep their artwork and background together.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.116

- Pages that repeatedly restore their own styles or rebuild list items can stay responsive while OLED Night applies dark colors.
- OLED Night yields to the browser during rapid redraws and stops caching oversized inline styles, reducing memory use when switching views.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.115

- Wide logos and stacked mobile wordmarks stay readable on black. Dark lettering gets lighter while bright brand colors stay intact.
- OLED Night now recognizes logos identified by their surrounding element or an encoded image filename. Small icons in links and buttons are easier to see, too.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.114

- Product photos stay visible when a gallery blends them into a light background that turns black.
- Buttons with a second background layer keep their labels readable.
- Floating field labels no longer overlap hidden placeholder text.
- Checkboxes and radio buttons with inset marks show which option is selected.
- Custom checkmarks, nested switch knobs and chart labels stay visible against dark surfaces.
- White icons inside SVG groups keep their contrast. Dark sponsor logos are easier to see.
- Selected text has a blue highlight and white lettering in passages and text fields.
- Background refresh work yields while you type.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.113

- Google Docs toolbar icons are easier to see on black. Colored icons keep their colors.
- Dark logos are easier to read, including PNG logos in Invert.
- Invert does less work when a page updates several things at once. Repeated logos load with fewer image checks.
- No new permissions. The Chrome theme stays at 1.0.5.

## 0.6.112

- Typing in search boxes on busy sites, like Amazon's search with its live suggestions, responds faster with OLED Night on.
- Hovering over rows and menus on large pages does less work, so pages stay responsive while you move the mouse.
- No new permissions; Chrome theme remains 1.0.5.

## 0.6.111

- Search boxes and sign-in fields that sites paint white with a shadow now turn dark, so typed text is readable.
- Pale shaded areas in light charts stay subtle instead of turning into bright grey blocks.
- Small dark line icons on buttons and links, like account-type icons, are lightened so they show on black.
- No new permissions; Chrome theme remains 1.0.5.

## 0.6.110

- Busy pages that change constantly, like inboxes and live feeds, scroll and update more smoothly with OLED Night on, especially on slower computers.
- No new permissions; Chrome theme remains 1.0.5.

## 0.6.109

- The optional "Leave a rating" link in the popup now appears after three days and three popup opens, instead of a week and five. It still shows at most once and never returns after you click or dismiss it.
- No new permissions; Chrome theme remains 1.0.5.

## 0.6.108

- Pages no longer flash bright white while they load. The page stays black until OLED Night has darkened it.
- Turning OLED Night on over a very large page (for example Slickdeals) no longer freezes it for seconds. The visible part darkens first and the rest follows in small steps.
- Sections that switch between light and dark themes, such as a panel that changes when you open it, no longer flash white.
- Short pay-later messages and other small text frames (for example Klarna on Depop) are readable, and see-through frames stay black instead of showing a gray box.

## Chrome theme 1.0.5

- Inactive tabs are true black again in horizontal and vertical tabs. The gray inactive tabs from 1.0.4 were confusing.
- The toolbar and address bar stay black to the eye: they are now near-black (#101012), just enough for Chrome to draw the active tab and tab dividers.

## Chrome theme 1.0.4

- The toolbar and address bar are true black again, matching the tab strip.
- Inactive tabs are dark gray with brighter titles, so tabs are easy to tell apart and read in both horizontal and vertical tabs.

## 0.6.107

- "Deepen blacks only" leaves light pages alone. It is meant for sites that are already dark.
- Dark text over an animated banner that the browser cannot read back stays readable. The banner is dimmed instead of the text turning light on a light sky.
- Long chat pages that re-render large code blocks (for example grok.com) stay more responsive. A 1600-line block now re-renders in about a third of the time, and opening a long thread full of icons no longer slows down as the thread grows.
- Switches with a light "off" track stay visible on dark panels, including Stripe checkout options and Material UI switches.
- Selected radio buttons drawn with a thick dark ring (for example on Stripe checkout) show their selected state on dark pages.
- Black payment-method icons next to their label (for example the card icon on Stripe checkout) turn light on dark pages. Colored brand icons keep their colors.
- Square toggle switches (for example on W3Schools) keep a visible track and knob, like rounded ones.
- Check marks drawn on a light checkbox on sites that are already dark (for example React Spectrum) stay dark, so checked boxes stay readable.
- Custom radio circles drawn next to a hidden radio button (for example in a booking site's settings dialog) show a clear ring and a bright selected dot on dark pages.
- Checked boxes in Google Calendar keep their light blue fill and a visible check mark. Empty Material-style checkboxes on light pages get a clear outline.
- Automatic looks more like Invert on bright pages: white cards turn black with a soft light glow, rows of logos flip to light ink, and bright brand-color sections stay readable. Invert no longer damages photos and dark overlays.
- Colored drawings and illustrations keep their own colors in Automatic.
- Icons on pale tinted circles stay readable, and dimmed calendar numbers with a light outline no longer smear.
- Status dots keep their colors on dark dashboards, and an old selected highlight in a sidebar clears when you move to another page.
- Text on vivid brand-color bands stays readable, and gray full-page panels on dark console pages (for example Google Cloud) turn true black.
- Gmail no longer repaints its hidden side-panel loader.
- Settings has an optional Buy Me a Coffee link. Nothing is locked behind it.

## 0.6.106

- Thin progress bars, such as Amazon's package tracker, show the filled part and the remaining track clearly on dark pages.
- Text placed inside a component's pill or badge (for example Etsy prices over product photos) takes light ink that matches the darkened pill.
- Gray loading placeholders on store pages (for example Costco) turn dark instead of flashing light gray.
- News sites that keep adding classes to the whole page after loading (for example g1) stay responsive sooner. OLED Night now checks such class changes against stylesheets the page loaded from other sites, instead of rereading the whole page each time.

## 0.6.105

- Pages that keep changing classes on the whole page while session recorders run (for example the g1 news site) settle sooner after loading.

## 0.6.104

- Product photos on stores that darken-blend the photo wrapper (for example REI) no longer render almost black.
- Toggle switches built from a hidden checkbox (common on store checkout pages) keep a visible knob on dark pages.

## 0.6.103

- Short tagline images under a site logo (for example an 11px slogan strip) are readable on dark pages.

## 0.6.102

- Google Sheets now shows light text on a dark cell grid in OLED and Soft Dark. The colors saved in the spreadsheet stay intact.
- Discord's unread server indicators stay visible against the dark sidebar.

## 0.6.101

- Opaque illustrations labelled as logos keep their original dark details, including the Glimbo portrait on Discord Bot List.

## 0.6.100

- ChatGPT keeps its OLED background when it rebuilds the page. The empty loading screen uses the last confirmed chat theme to prevent a white flash for dark-theme users. Switching to ChatGPT's light theme still works.

## 0.6.99

- Twitch stream titles, uptime, About headings and bios stay readable on dark panels when a channel uses a bright accent color.

## 0.6.98

- Robinhood's native dark theme keeps the lime Legend link and the readable gray disabled Review button.
- SoFi Help Center search has a visible keyboard focus outline. SoFi's loan calculator uses neutral number-field text and resting borders with cyan focus feedback.

## 0.6.97

- Text on picture cards is readable again when the picture sits in its own empty layer behind the text, such as the light "Add $X more to get an extra $25 coupon" card in the Bambu Lab store cart. OLED Night only recognized pictures drawn as images, so it turned the text light on top of a light picture. The text now keeps its original dark color over the picture.
- Long Wikipedia articles load faster. When Wikipedia's skin styles arrived after the article, OLED Night started over and recolored the whole page. It now rechecks only what it had already colored before those styles arrived. On a long article this cut the browser's busy time during page load by about 40% in testing (from about 6.1 to 3.5 seconds). The fundraising banner also no longer makes it recolor the whole page.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.96

- Buttons in emails are readable again when the email forces the button text to black, such as the "Track Your Shipment" button in an order email in Gmail. The button and its outline turned dark, but the text stayed black on black because the email's own color setting outranked OLED Night's. The text is now light.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.95

- Typed text is visible again in text boxes on pages that OLED Night treats as already dark, such as the Bing home page with its photo wallpaper and the Zoom sign-in page. The white search or sign-in box turned dark, but the text inside the box stayed black. A white box counted as a light area to repaint only when it held text or other elements, and an input box holds neither, so its typed text was skipped. Text boxes, text areas and dropdowns now count too, and their typed text, placeholder and cursor turn light with the box.
- Amazon search: several newer parts of the results page are readable on black.
  - The Prime "FREE delivery" line no longer shows dark text on black.
  - The same-day delivery carousel ("Delivered in 39 minutes") is dark, with light product names, ratings and delivery lines. The orange delivery time keeps its color.
  - Sponsored carousel cards no longer show pale prices and titles on white.
  - The "Narrow your search" tiles and the sort menu label are readable.
  - "Crazy-good finds" product panels are dark instead of white with pale prices, and blue links such as "One-time purchase" are light blue.
  - Sale percentages and cart prices use a lighter red that is readable on black.
  - The cart sidebar is dark, with a light subtotal and delivery note. Its quantity control stays white with dark text, so its icons stay visible.
  - Many of these parts use Amazon's own color settings, which the page leaves unset. OLED Night now sets them, so later Amazon widgets that use the same settings turn dark too.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.94

- Amazon search: the "+18 other colors/patterns" link under each product's color swatches is readable again. Its link text was turned light blue while the swatch row behind it stayed white (about 1.8:1); the swatch row is now black like the rest of the card, and the swatch colors are unchanged.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.93

- Text that a site forces to a dark color from inside a CSS cascade layer is readable again. Sites built with Tailwind 4 mark utilities such as `text-secondary!` as `!important` inside `@layer utilities`, and a layered important rule outranks any unlayered one, so article text stayed dim grey and headings stayed black on black (a Saily blog article, for example). OLED Night's own forced colors now sit in a cascade layer declared before the page's layers, so they win. The same applies to backgrounds and borders forced that way.
- Forms whose fields have no real border (the outline is a one-pixel ring shadow, as on the Claude Console and many Tailwind or Radix based sites) now keep a visible field outline on black. Text boxes, dropdowns and text areas no longer blend into the page.
- Option cards used as radio buttons or checkboxes: the small round or square marker now has a clear edge, the selected marker keeps its accent color with a light dot, and the card itself keeps a quiet border.
- Dark-themed components that outline a field with a translucent white ring (Radix Themes "classic" fields, for example) keep that outline instead of having it dimmed away.
- Colors written with CSS relative color syntax (`hsl(from ...)`, `hwb(...)`) are now understood, so borders, text and shadows that use them are adapted instead of being left dark on dark.
- Colored state rings (errors, focus), soft drop shadows, wide halos and page-colored gap rings are unchanged.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.92

- Customer logo walls ("Trusted by" rows such as Netflix, eBay and F1 on contentrewards.com): dark logos are flipped light instead of staying dark on black. OLED Night only lightened images named as a logo; these files are named by brand only. A row of three or more SVG images, at least two of them wide wordmarks, whose pixels are dark and colorless now counts as a logo wall. Colored logos, photos, single images and rows of square icons such as emoji are left alone.
- A dark wordmark that is the only content of a site's home link (the header logo) is lightened, even when it is not named as a logo.
- Profile photos drawn through an SVG mask (Facebook's Marketplace seller card) are no longer dimmed. OLED Night darkened the mask's white circle as if it were a pale shape, and a mask's brightness decides how much of the photo shows. Shapes inside a mask now keep their authored paint, so status cutouts on small avatars also stay intact.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.91

- Light text is no longer left on a light surface. OLED Night lightens text on the assumption that the surface behind it turns dark; it now checks that it did. When a surface stays light, OLED Night darkens it, or keeps the text dark when the light paint is meant to stay (for example a white matte over a product photo).
- Gradients the mapper did not recognize are now darkened too, including gradients wrapped in `image-set()` and gradients painted by a card's `::before` or `::after` layer.
- Embedded frames: a frame stays see-through only when the paint around it is clear or dark. White or gradient cards painted by the iframe element or by an embed wrapper (such as a custom `<survey-embed>` tag) now get a black frame, including when the card style arrives after the frame has loaded. Frames from another site cannot be inspected and stay see-through as before.
- Amazon search: the size filter buttons (S, M, L and others) are dark with a readable label. They stayed white while their label was lightened.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.90

- Pale yellow and lime gradient buttons: the label is readable again. Their mapped gradient was a bright olive or green that left light text at under 2:1; each stop is now kept dark enough for 4.5:1 at any Contrast setting, and darker gradients (blue, red) keep their light-to-dark shading.
- Dark green, maroon and other dark colored icons are lightened with their hue when they would fall under 3:1 on black. Mid-tone brand colors (a #cc0000 heart, a green check) still keep their own paint.
- Logos that lazy loaders swap in after a placeholder are checked again when the real image loads, so dark wordmarks no longer stay dark on black.
- Single-page sites: the logo check budget starts over after each in-app navigation, so logos on later views are still lightened.
- Smoother Gmail and other long lists: hovering or scrolling over rows does about half the work it did. Each row the pointer crosses was rechecked twice, once right away and again on the next frame; it is now rechecked once.
- Older Amazon pages such as the "Continue shopping" check: the yellow button now turns dark gold with a readable label, and the white band behind the footer links is gone. Their styles use prefixed `-webkit-` gradients, which were left unchanged while their text was lightened.
- Google Travel's price survey and other embedded cards whose frame paints its own white background: the card is now black with light text instead of light text on white.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.89

- Gmail dark theme: the inbox and message panel, which Gmail now paints as one translucent grey card, is true black with a faint edge instead of staying grey.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.88

- Sites that switch to their own dark theme after loading (DeepSeek and others using a `data-theme`-style attribute on the page): OLED Night now notices the switch and turns their dark grey into true black, instead of staying in light-page mode with grey surfaces and leftover light-theme colors.
- Dark Reader running at the same time: OLED Night now uses Dark Reader's documented opt-out tag while it styles a page, so Dark Reader's grey (#181a1b) no longer covers OLED black. Pages where OLED Night is off are left to Dark Reader.
- Amazon Business in Invert mode: the notification bell in the top bar is visible again. It was flipped back to dark like a photo, on a bar that invert had already made dark.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.87

- White cards on white pages (rewards pop-ups, sign-in boxes) keep a visible edge. Their dark drop shadow disappeared once the card and page were both black; it now becomes a faint light outline with a soft glow sized to the original shadow. The card itself stays black. Rounded notice panels a shade darker than their page get the same faint outline.
- DeLonghi and other sites that fade their page background: the light page is no longer mistaken for a dark one. OLED Night read the fade while it was still starting from its own black, so it only deepened blacks and left navy logos, icons and outlines dark.
- Dark navy icons and wordmarks (including logos drawn from an SVG symbol) are lightened with their hue instead of staying invisible on black. Vivid dark buttons such as a royal navy checkout button keep their color instead of turning near black.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.86

- Gmail (dark theme): text typed in the focused search box is light again. Gmail renamed the classes of its search form, so the box turned white-on-focus with black text that OLED Night then darkened. The search form is now recognized by its role.
- Email buttons that use a thick border in their own color as padding (Slack and many others) are now one solid surface. Previously the border was lightened like an outline, leaving a dark bar inside a bright frame.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.85

- YouTube phone verification and other standalone YouTube forms: typed text, labels and placeholders are now light on black instead of dark gray. These pages use generic Polymer text colors that the YouTube palette did not cover.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.84

- Stripe (and other layered cards): card titles no longer turn pale over a white card. A title keeps its original dark ink when the card artwork behind it is a photo in another layer of the card, or a canvas that is actually painted. See-through particle canvases are still treated as empty.
- Includes the unreleased 0.6.83 changes below.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.83

A readability pass from an audit of about 140 popular sites, comparing every piece of text with and without OLED Night.

- White buttons with a rounded-corner mask (AlphaSense's "Get Started for Free") no longer keep a white background under lightened text. A gradient mask over an element with content is now treated as a surface, not as icon ink.
- Buttons whose component forces its slotted label color (Microsoft's "Shop now") get readable labels. The component's own stylesheet outranked every page-level override, so the override now also answers from inside the component.
- Headings next to hidden or decorative imagery (Stripe, Calendly, Duolingo) no longer stay dark on a black page. Only imagery that is visibly painted, and not a vector file, keeps the text beside it in its original color.
- Components whose names merely sound like media (Rotten Tomatoes' tile carousels and their Watchlist buttons) are themed when they contain text. Players, lightboxes and embeds are still left alone.
- Text on yellow, lime and sand bands (CNET, TechCrunch, Mailchimp, Robinhood) clears normal reading contrast; these bands map a little deeper.
- Sprite icons on bright tinted buttons follow the darkened button and turn light, like icons on white buttons already did.
- Section photos placed behind the page with a negative z-index (AlphaSense's closing banner) are visible again instead of being buried under the black page, so the dark heading on them is readable.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.82

- Gmail (dark theme): the yellow "New message" bar's Show and Ignore links are readable again. They were turned light gray while the bar kept its yellow. Links and buttons now get light text only when they sit on a light surface they paint themselves, and text that has lost contrast on a tinted light surface is darkened instead.
- Google Calendar and other Google apps: barely blue fields and editors (such as the event editor's location, guests and description boxes) are now a near-neutral dark gray instead of blocks of navy. Clearly tinted surfaces keep their hue as before.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.81

- Zillow (and other Next.js sites): the search map no longer breaks with "Uh oh, something broke". OLED Night was tagging invisible page metadata (`<script>`, `<style>`, `<link>`, `<meta>` and similar tags) with its paint attributes. Next.js compares those head tags against the server copy, saw a difference, and inserted them again, so scripts such as Google Maps ran twice. Non-rendered tags are now left untouched.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.80

- ChatGPT: Word (.docx) and PDF file previews are now dark. Both rendered as white pages even in ChatGPT's dark theme; OLED Night now inverts only those pages while ChatGPT is dark, and flips images inside Word documents back to their real colors. PDF pages are drawn as a single image, so photos inside PDFs also appear inverted. Text, Markdown, code and JSON previews were already dark; Excel previews are covered by the 0.6.78 spreadsheet fix.
- Includes the unreleased 0.6.79 changes below.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.79

- Welcome page on first install (store installs only): how to pin OLED Night, what each mode does, and your current shortcuts, with links to Settings and the companion Chrome theme.
- Store name, description, shortcut names and the welcome page are now translated into German, Russian, Romanian and Spanish.
- A small, dismissible "Leave a rating" link appears in the popup only after a week of use and five popup opens, and never again once clicked or dismissed. It links to the Chrome Web Store or Firefox Add-ons reviews page.
- Popup: visible keyboard focus outlines on links, menus and checkboxes.
- Store summary now uses more of its 132 characters, in all five languages; translated full store descriptions for German, Russian, Romanian and Spanish are in `store/listing-i18n/`.
- Five store screenshots (adds a dashboard before/after, the welcome page and per-site Settings) and a darker, lighter-text marquee.
- New 1400x560 store marquee tile and 1280x640 social preview image; website gains Open Graph and Twitter card tags, structured data, measured performance numbers, a tested-sites list, plain-language permissions and recommended OLED settings.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.78

- ChatGPT: spreadsheet and CSV file previews are now dark. ChatGPT draws that grid on a canvas and kept it white even in its dark theme; OLED Night now inverts only that grid while ChatGPT is dark, keeping selection colors. Previews ChatGPT already shows dark, and the light theme, are unchanged.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.77

- Make YouTube Music true black. Its header, side guide, player page and player bar used YouTube Music's own `#030303` and `#212121` color tokens, which OLED Night did not reach. Menus and dialogs stay slightly raised so they remain distinct.
- Apply the Amazon tuning to every Amazon country storefront (amazon.ca, amazon.co.uk, amazon.de and others), including the fast search results path that previously ran only on amazon.com.
- In OLED mode, Amazon home cards and lower sections are now true black with a thin outline instead of dark grey.
- Reports: add an optional problem type. When chosen, the public GitHub tracking issue is titled with the site domain and that type (for example "music.youtube.com: Background not black") and lists the extension version and mode. Notes, other diagnostics and screenshots stay private. Reports without a type, and all reports from older versions, keep the generic title.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.76

- Reduce lag when moving the pointer over large articles (Wikipedia, Stack Overflow). Hover now re-reads only elements that a page's hover rules can actually repaint, instead of refreshing the whole layout. Pointer-related long tasks dropped from about 1.5 s to 0.7 s on a Wikipedia article and from 4.3 s to 0.1 s on Stack Overflow.
- Let background refresh after page load use idle time more efficiently, so long pages settle faster with fewer small tasks.
- Keep white artwork on dark cards visible, such as the weather moon icon on Weather.com. Pale artwork on light cards is still darkened.
- Keep consent-banner buttons readable when a site uses very specific `!important` colors, such as Stack Overflow's "Customize settings".
- Keep small logo tiles visible, such as Stack Overflow collective logos, by preserving the light plate behind the logo image.
- Theme consent dialogs whose frame starts collapsed and grows later, such as BBC's privacy dialog.
- Add five lab regressions: dark card artwork, consent banner, logo tiles, growing frame and large layout hover. Each is checked in Chrome and Firefox except large layout hover, which is Chrome only.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.75

- Make rapid brightness and contrast slider previews smoother on large recolored pages. Slider changes within 16 milliseconds share one color update, and the final saved setting applies immediately.
- When stylesheets change during a page refresh, skip repainting elements that already picked up the latest change.

## 0.6.74

- Speed up Amazon.com search in automatic mode by styling repeated results, filters and controls with a shared stylesheet. Newly loaded cards get dark colors without a per-element scan.

## 0.6.73

- Keep Instagram-style selected radio dots readable when the site draws the marker beside a hidden native input. Preserve empty choices, colored markers, product swatches and the site's selected values.
- Cover actual marker pixels, keyboard selection and pause restoration in Chrome and Firefox across native light/dark pages, Automatic/Full recolor and OLED/Soft Dark.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.72

- Give embedded YouTube live chat and chat replay an OLED background and readable messages and names. Video players keep their own colors.
- Includes the Gmail typing and stylesheet performance changes from the 0.6.71 candidate.

## 0.6.70

- Coalesce parser-driven page changes before painting instead of repeatedly flushing styles between small HTML fragments. Keep early dark rendering while avoiding repeated root color measurements during script-heavy page loads.
- Recheck only unfinished native dark cards when parsing completes, preserving their raised surfaces without starting another whole-page inbox refresh. Keep same-frame repairs during loading animations.
- Avoid repeated whole-page measurements when page scripts send duplicate load notifications for an unchanged cross-origin stylesheet. Compare the sheet identity, loading attributes, media and disabled state before scheduling more paint work.
- Keep genuine resource loads, stylesheet replacements, CSSOM media changes and disabling or restoring a sheet responsive. Add Chrome and Firefox regressions for the unnecessary work and for those visible text updates.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.67

- Stop repairing inherited text color on empty native dark layout containers. Their text-bearing descendants keep their own readable ink, while hover and typing avoid repeatedly invalidating the whole document.
- Cover large Gmail-like and generic dark pages with native hover and reply input, paired dispatch and render timing, document measurement counts and style recalculation budgets. Preserve actual root text, generated labels and paint, controls, newly inserted text and artwork, with Chrome and Firefox regressions.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.66

- Keep inherited text brightness stable when moving the pointer over Gmail messages and other recolored pages. Hover, focus and small content updates now measure the original ancestor colors instead of recoloring an already-mapped foreground again.
- Keep rich reply typing local to the edited text instead of repeatedly scanning quoted messages. Recheck broader editor selectors after typing pauses, keep embedded controls responsive to keyboard color changes, and preserve dynamically colored currentColor artwork.
- Add native-pointer Gmail and generic-page regressions in OLED and Soft Dark, plus Firefox coverage for inherited text, shadow and assigned content, vector ink, dynamic updates, artwork preservation and restoration. Keep genuine authored hover colors responsive, including at reduced brightness.
- Keep native secondary text and background-only inbox updates local to their rows. Regression checks reject unnecessary ancestor measurements while preserving inherited colors and CSS priority.
- No new permissions; Chrome theme remains 1.0.3.

## 0.6.65

- Make Google Docs document canvases dark with readable light text in Automatic and Full recolor, including newly inserted page canvases and Soft Dark appearance.
- Keep the display treatment scoped to document canvases. Preserve saved/exported pixels, unrelated canvases, explicit preserved colors and Deepen mode; avoid double inversion in Invert mode.
- Add Chrome and Firefox rendered-pixel regressions and document the displayed-artwork color tradeoff. No new permissions; Chrome theme remains 1.0.3.

## 0.6.64

- Keep App Store privacy and accessibility icons readable when the page already inverts their SVG wrappers for dark mode.
- Preserve authored icon colors through that inversion in Automatic and Recolor modes, including inherited currentColor and two tone badges. Cover rendered pixels, live filter changes and disabling the extension in Chrome and Firefox.
- Keep Apple Ads checkbox edges and selected checkmarks readable, and distinguish filled and empty popularity dots through live updates. Preserve native behavior and restore authored paints when disabled.
- Store optional report details and screenshots privately for up to 30 days, including reports sent by older clients. Publish only a generic GitHub tracking issue and require verified maintainer authentication for all report and image reads, including old screenshot URLs.
- Clarify private submission and public comments in the popup, website and store privacy copy. Add explicit local maintainer retrieval and legacy preservation tools; keep real reports out of source and releases.

## 0.6.62

- Keep Google Analytics chart axes and legend labels readable in OLED and Soft Dark appearances, and darken its country map without changing other canvases or chart-series colors.
- Cover dynamic label redraws, site isolation and restoration on disable. This changes rendering on Google Analytics webpages; it does not add analytics collection to OLED Night. No new permissions; Chrome theme remains 1.0.3.

## 0.6.61

- Lift dark neutral and colored logo lettering without an outside glow, retaining transparent edges, bright accents, solid icon plates and product media.
- Include bounded logo checks on native dark pages in Automatic mode; clean rendering filters on disable, including shadow roots. Add Chrome and Firefox pixel coverage. No new permissions or tracking; Chrome theme remains 1.0.3.

## 0.6.60

- Darken TikTok Studio's layered shell and sidebar gradients while preserving image URLs, layer order, full-bleed photographs and caption overlays.
- Include the unreleased 0.6.59 LinkedIn repair for black title/truncation strips after scrolling. Add browser, pixel and cache-isolation regressions; retain existing performance gates.

## 0.6.58

- Preserve readable SVG music-control symbols, including disabled Skip, selected Follow and Shuffle states.
- Keep proven retained-card colors stable through later background updates without adding viewport work for unchanged surfaces. The separate Downdetector report remains unverified.

## 0.6.57

- Keep LinkedIn profile headings and Google Calendar booking surfaces continuous inside native dark cards while preserving focus, selection and artwork.
- Repair light shadow-component labels on dark pages and SVG controls whose shared symbol arrives late. Add repeated-update, restoration and rendered-pixel checks.

## 0.6.56

- Keep CSS-generated switch thumbs visible in both states without changing decorative shapes or colored thumbs.
- Add Chrome and Firefox keyboard, state, focus and actual thumb/track pixel regressions with existing performance and media gates retained.

## 0.6.55

- Preserve product photos, transparent color swatches and selected radio indicators; keep related header surfaces continuous and raised cards distinct.
- Bound large page updates and reduce focus/navigation work. Use ChatGPT's native palette with CSS-only OLED base surfaces for streaming conversations.

## 0.6.54

- Keep filled/unfilled rating stars visible, including Backcountry, without changing the rating.
- Give ChatGPT's empty and expanded composer a consistent raised surface. Cover live updates, expansion/collapse and disable restoration.

## 0.6.53

- Preserve product photos on native dark pages by correcting multiply/darken blending against a recolored tile.
- Add Chrome and Firefox live-image/restoration checks and Chrome rendered-pixel coverage for the native-dark product-image case.

## 0.6.52

- Keep Suno-style selected button icons readable after darkening and avoid inverting already-lightened ink.
- Retain raised native dark cards in Hetzner Cloud Console. Add selection, live-update, disable and explicit Deepen-mode regressions.

## 0.6.62

- Restore readable Google Analytics chart axes and legends while preserving data series colors.
- Darken the Analytics map canvas without filtering map controls or other canvases. Disabling OLED Night restores the original chart and map paint.

## 0.6.51

- Give the report form enough height even when OLED Night is paused, with fixed actions and a scrolling body.
- Simplify the form around notes and an explicit screenshot button. Capturing opens image review immediately; paste/upload and privacy details stay expandable.
- Show actionable feedback beside the report button when a page is disconnected or unresponsive, and prevent overlapping report requests.

## 0.6.50

- Keep proven background-only updates immediate instead of retaining offscreen rows in viewport tracking. This avoids repeated geometry work during animated inbox/list updates while preserving the conservative path for other page changes.
- Add alternate browser shortcuts: Ctrl+Shift+9 pauses or resumes OLED Night everywhere; Ctrl+Shift+8 toggles the current site. Keep existing shortcuts and custom assignments; show the keys actually registered by the browser in the popup and Settings.
- Cover conflicting extension shortcuts in real Chrome and retain the existing frame-throughput, contrast and component regression checks.

## 0.6.49

- Keep compact neutral switch thumbs visible against their tracks in both states, including Suno-style billing toggles.
- Darken bright generated button surfaces in automatic dark-page mode so PostHog-style action labels remain readable.
- Preserve authored text colors over promotional images inside busier cards, including Uber Eats-style yellow artwork.
- Give enabled checkbox, radio and switch boundaries enough contrast without brightening ordinary separators. Cover light DOM and shadow-root checkboxes, checked states and restoring authored styles on disable in Chrome and Firefox.
- These regression fixtures reproduce the reported rendering patterns; they do not establish a full authenticated audit of the four sites.

## 0.6.48

- Simplify site reporting with a full-width form, optional details and always-visible Cancel/Submit buttons.
- Restore native image paste focus, request optional clipboard access only from Paste image, and add an explicit Screenshot this site action with tab-change protection.
- Let reporters click an attached image to review it before sharing. Successful submission closes the form and shows a Successfully submitted confirmation with an issue link.

## 0.6.47

- Keep thin currentColor hamburger/close strokes readable inside compact controls, including rotated and hidden expanded states.
- Keep compact, explicitly identified inline SVG wordmarks readable on darkened surfaces, including wide animated navigation logos and paths added after loading. Preserve colored paint, unlabelled illustrations, larger artwork and adjacent opacity animations. Add synthetic Chrome/Firefox coverage for resting, focused, expanded and disabled states.
- The Anthropic hero text report remains open: animation interruption probes have not reproduced a stuck grey state. This wordmark correction does not establish a fix for that separate symptom.

## 0.6.46

- Preserve authored caption colors over hero artwork when an inline `<picture>` wrapper has no box but its positioned image fills the slide. Keep the image and its colored artwork unchanged; add a synthetic DMV-style carousel fixture with painted-pixel contrast checks.

## 0.6.45

- Preserve exact Google Sheets-style palette swatch colors, including white, grays, saturated colors, pastels and custom colors, while darkening the surrounding menu. Add a synthetic test-site case and Chrome/Firefox regressions for opening, selecting and updating colors.

- Repair compact control symbols with explicit neutral fills or strokes, including filled Send-style arrows that cannot inherit an outer SVG color override. Inspect local definitions or bounded, same-origin SVG assets; preserve colored and uncertain artwork, avoid redirects and stop pending work when disabled.
- Expand the synthetic chat interface regression across Send/Stop transitions, voice, disabled controls, keyboard focus, sidebar and response actions, opened menus/dialogs, late controls and narrow layouts. Check actual Chrome pixels and Firefox rendering states, preserving colored artwork and authored output on disable.
- These fixtures cover rendering patterns; the full authenticated live ChatGPT audit remains unverified because its security verification blocks browser access.

## 0.6.44

- Keep compact SVG sprite controls readable by repairing their inherited currentColor, including voice waveforms whose referenced strokes cannot be fixed through fill overrides. Preserve explicit sprite brand colors and readable native icons.
- Extend the synthetic ChatGPT lab fixture with local/external voice sprites, light/dark button surfaces, already-readable icons and colored sprite artwork. Verify composited Chrome pixels as well as both browsers' inherited ink contrast.

## 0.6.43

- Keep neutral Stop icons readable when Automatic mode darkens a light authored control on a dark page. Preserve dark-button inversion, colored artwork and non-control SVGs; add synthetic painted-pixel and text-contrast coverage with immutable-base Linux proof.
- Add a CI-only immutable-base report reproduction for the exact named public-lab assertion. Keep Chrome and Firefox reports separate and retain original base JSON before fixed results.
- Add the Windows MXC-only headless Chrome sandbox flag to existing test launchers; other launch defaults remain unchanged.

## 0.6.42

- Keep the report confirmation and optional notes; add an optional screenshot by drag and drop, Ctrl+V / ⌘V, Paste screenshot or file selection. Preview and remove images locally before explicit submission; never capture screenshots automatically.
- Resize/re-encode attached images without filenames or original metadata. Send the chosen image with the confirmed report, preserve duplicate protection and host the public attachment for up to 30 days. Request Firefox website-content consent only for an attached image.
- Cover local preview, removal, cancellation, explicit paste, submission, retry, expiry and invalid-image rejection with behavioral checks. Keep test browser launches hidden.
- Protect transparent and dark native links/buttons before their first interaction, and other semantic controls after interaction, from CSSOM background changes between measurements. Add first-entry and later-animation-frame regressions to the public CVS fixture.

## 0.6.40

- Read hover/focus styles after later event microtasks edit CSSOM; add deferred stylesheet hover/focus tests to the public CVS case.
- Update only changed paint overrides instead of rewriting every property; preserve repair after frameworks replace inline styles. Avoid extra computed-style passes when unrelated CSS transitions cannot affect a batch.
- Release detached shadow components and queued elements immediately on removal, including background tabs.
- Keep small monochrome checkout icons visible on native dark pages without changing colored payment brands or ordinary artwork. Neutral inline SVG badges invert their paired dark/light detail together; gradients, translucent brand colors and unknown referenced artwork stay untouched. Add fake Stripe-style checkout coverage with painted-pixel and mixed-paint assertions.
- Add a public mail-update performance case and required Chrome/Firefox native-versus-active animation tests. Gate frame throughput, p95 gaps and stalls; also gate Chrome script/style work and collected heap growth, plus component lifetime in both engines. Existing performance and screenshot limits remain unchanged.
- Explain report payload and GitHub retention before explicit Send; prevent duplicate drafts and sharing after cancellation. Add confirmation and cancellation regression checks without sending test reports.

## 0.6.39

- Discover late custom-element shadow roots without waiting for hover/focus. Add a cold-load regression and bounded discovery workload to the performance checks.
- Avoid empty generated-paint reads in small readable stylesheet scopes while retaining conservative reads for uncertain scopes. Recheck each batch and cover late CSSOM, adopted-sheet and exported-part labels.
- Preview scrubbed public diagnostics before opening a GitHub issue draft. Add reporting privacy/consent tests and a gated automatic-release contract; retain full reports as local downloads.

- Pair unlabelled light banners and email panels with readable ink on native dark pages in Automatic mode. Repair neutral dark newsletter text on solid dark canvases while preserving readable native text, status colors, artwork and explicit Deepen behavior.
- Use primary text brightness for enabled form values. Keep placeholders distinct and recognize compact colored logos by CSS and semantic labels without inverting brand colors.
- Add Gmail-style newsletter, Robinhood-style onboarding and SynXis-style booking regressions to the public lab and required Chrome/Firefox release checks, including mobile layout, focus, dynamic copy, preservation and disable restoration. No new website access permissions; Firefox adds optional report-sharing consent. Companion theme unchanged.

## 0.6.38

- Flush interaction-created surfaces before another paint, including mutations still queued in the page's event handlers. Discover late shadow roots and restore replaced adopted stylesheets.
- Keep deterministic CVS stress failures release-blocking, preserve performance budgets and reduce obsolete CI work. Chrome and Firefox store submissions use their configured APIs.

## 0.6.36

- Handle hover and focus changes inside nested shadow components, where browsers hide internal moves from the document listener. This fixes pale CVS navigation hover backgrounds and other component-based controls.
- Process composed events once, remove component listeners on disable/detachment, and restore them when reenabled. Keep interaction scans local and leave native select popups alone.
- Add real-pointer Chrome and keyboard Chrome/Firefox regressions. No new permissions; companion theme unchanged.

## 0.6.35

- Keep native text and logos legible over full-bleed images and videos that follow the copy in the DOM, including Apple heroes. Preserve opaque child panels and image captions.
- Make full-width neutral navigation and flyouts opaque OLED black without flattening raised cards.
- Keep dark shadow components stable through large ancestor updates. Recolor hovered/focused table rows as a unit, including sibling cells; handle bright interactive regions on native dark pages without overriding Deepen blacks only or ordinary content.
- Preserve layout and opacity transitions while suppressing color flashes during recoloring. Add Chrome and Firefox media/navigation regressions. No new permissions; companion theme unchanged.

## 0.6.33

- Keep YouTube's inline description and chapter text readable, including expanded descriptions and later renderer updates. Preserve colored annotations and highlighted text.
- Keep the animated like icon visible without changing SVG masks or pressed inverse buttons. Give the search button and chapter links native dark colors.
- Add Chrome and Firefox regressions based on the live YouTube failure, including ancestor background settings. No new permissions or body observers; companion theme unchanged.

## 0.6.32

- Reduce interaction recoloring globally: hover, focus and clicks reread changed controls and individual ancestors without disabling recoloring across entire page layouts. Recognize custom dropdown triggers using ARIA and data-action attributes.
- Improve external UI image/sprite visibility, including Amazon Business's bell and All menu. Keep ordinary content images unfiltered.
- Make broad flat page layouts black while preserving raised cards, borders, gradients and chart fills.
- Add large-page interaction and external-asset regressions in Chrome and Firefox. No new permissions.
- Companion theme 1.0.3 strengthens active-tab/toolbar separation and removes two unsupported Chrome color keys. Add a separate theme upload target to store automation.

## 0.6.31

- Keep ratings, progress and nested bar fills visible instead of mapping them to black panel backgrounds. Preserve widths, zero values, hue and transparency; includes narrow layouts and generated progress fills.
- Keep neutral SVG chart marks and labels readable while darkening the plot background.
- Skip transition guards on batches that have no transitions, reducing style invalidations during streaming updates. Preserve the conservative path for SVG and generated content.
- Include invisible data graphics in broken-site reports. Ignore inactive outlines. Add Chrome and Firefox regressions; no new permissions, companion theme unchanged.

## 0.6.30

- Leave password-manager inline menus untouched when they use a protected manual popover host. This prevents OLED Night from competing with Bitwarden's own attribute and style guard while preserving normal site popover recoloring (issue #3).
- Retain the YouTube native Light-theme correction from 0.6.29 (issue #1), which had not reached Chrome because its store upload failed.
- Add a regression for protected custom-element and div menu hosts. Store submissions now log the Chrome item's published and submitted revision states plus redacted API error codes to make upload failures diagnosable without exposing credentials or user data. No new permissions; companion theme unchanged.

## 0.6.29

- Fix YouTube's white masthead and nearly black text when its native theme is Light (issue #1). Automatic mode now reads YouTube's native dark color palette, including its renamed tokens, and keeps page surfaces OLED black.
- Apply the palette through CSS without changing YouTube's saved theme, traversing its player components, or inverting video. Delayed styles are handled by watching stylesheet changes in the document head only. Pausing OLED Night restores the original light or dark colors.
- Add Chrome and Firefox regressions for header/text contrast, theater layout and media preservation, native-theme restoration and shortcut toggling, plus Chrome coverage for late styles, brightness and inverse buttons. No new permissions; companion theme unchanged.

## 0.6.28

- Add **Alt+Shift+E** to turn OLED Night on or off everywhere, including sites with forced modes (issue #2). Resume restores saved site rules, tuning, appearance and schedule.
- Add a master switch beside the popup title and show both customizable shortcuts in the popup and Settings. **Alt+Shift+D** keeps toggling the current site; while paused everywhere, it leaves saved rules unchanged.
- Verify global pause/resume across tabs and embedded frames, new page loads while paused, preserved site settings, rapid shortcut presses, and Chrome/Firefox shortcut registration. No new permissions; companion theme unchanged.

## 0.6.27

- Keep white cards distinct from the true-black page and retain authored outlines. Sketchfab's white Getting Started card previously collapsed into the same black as its surrounding page.
- Preserve the depth of colored gradients and the brightness of their white labels. Flat colored controls retain their existing dark mapping for contrast.
- Preserve intentionally transparent embedded frames, so a canvas viewer can show the host page's backdrop instead of an extension-painted black rectangle.
- Add Chrome regressions for card separation, outline visibility, gradient depth, and transparent canvas frames. The reported Amazon sort delay remains unresolved.

## 0.6.26

- Leave password sign-in pages with an active CAPTCHA provider entirely native so OLED Night cannot interfere with token generation or form submission. The Industrie Australia login page uses Shopify's CAPTCHA bootstrap. This safeguards the form; the exact provider-side failure is not directly observable without submitting credentials.
- Recheck the controlled menu and existing contents when a trigger expands, and observe `open` state changes. This fixes Industrie Australia's white mega-menu labels after the menu appears.
- Preserve outline SVG geometry and recolor its root tile. This fixes the white square header icons on Industrie Australia.
- Add Chrome regressions for all three cases. Amazon's reported 5–10 second native sort delay remains unresolved; a Chrome-control click is not an input-to-paint measurement.

## 0.6.25

- Keep text legible on light photographs used as full-bleed sibling media behind promotional and hero copy. This addresses the observed Walmart and Microsoft overlays without changing the image files.
- Recolor dark generated icon glyphs on newly darkened headers, including Ralph Lauren's search icon.
- Leave the browser's native select opening path alone during pointer and keyboard interaction. The static dark option styling remains active. This removes one extension handler cost, but the reported Amazon delay is not yet proven resolved.
- Add Chrome regression fixtures for image overlays, generated icons, and native select events. Audit 52 live Chrome pages and document both findings and coverage limits in [the October 1 audit](maintenance/audits/AUDIT-2026-10-01.md). No new permissions or theme changes.

## 0.6.24 (local package)

- Restore OLED Night's constructed stylesheet when a web component replaces its `adoptedStyleSheets` after initial styling. This keeps mapped text and its background together in dynamic shadow roots such as Adobe account cards.
- Raise the contrast of small, labeled icons that the page intentionally fades on a light surface when OLED Night darkens that surface. Normal images and icons on originally dark surfaces retain their appearance.
- Add Chrome and Firefox regressions for stylesheet replacement and faded icons. No new permissions or theme changes.

## 0.6.23 (local package)

- Recolor Gmail's light reading pane, authored email tables, search field, and search suggestions as complete regions even when Gmail's surrounding shell is already dark. This fixes white message bodies and black suggestion text on a dark popup.
- Keep the email's light `color-scheme` for `WindowText` resolution, then map its actual text and background together. Scope the extra work to Gmail's affected regions without a page-wide query on each interaction.
- Replace the Gmail contrast fixture with a native-dark shell, white email and popup, and dark authored text; verify disabling the extension restores the original colors.

## 0.6.22 (local package)

- Restore Gmail email paragraphs that use the system `WindowText` color. The extension's dark color scheme made them white on a sender-authored white email canvas; Gmail message content now resolves system colors in a light scheme.
- Darken Gmail's search suggestion panel so recolored light suggestion text remains readable.
- Add Chrome regression checks for both contrast failures. No new permissions or theme changes.

## 0.6.21 (local package)

- Preserve pale, darken-blended image mattes positioned above product photos. OLED Night had turned Amazon Grocery's matte black and hidden fully loaded product images.
- Reduce glare from Amazon's collapsed Compare circles without changing product image files.
- Defer native select ancestor recoloring until interaction settles so opening a sort menu does not recheck a large ancestor subtree before the popup paints. The select and its options still update immediately.
- Add Chrome regression checks for the image matte, Compare control, and native select opening path. No new permissions or theme changes.

## 0.6.20

- Recheck a page's original light or dark theme when its root or body inline styles change after load. Pages such as iFixit can declare a light color scheme late; OLED Night now measures with its forced dark scheme temporarily off so dark text is recolored for the black background.
- Add Chrome and Firefox regression checks for a delayed light theme. No new permissions or theme changes.

## 0.6.19

- Preserve dark square app icons with transparent corners. The logo readability filter now inverts sparse dark lettering, while leaving filled icons and their brand colors intact. This fixes the white OLED Night icon on the Mozilla Add-ons developer dashboard.
- Add Chrome and Firefox regression checks for a dark app icon. No new permissions or theme changes.

## 0.6.18

- Keep Amazon-style product photos visible when an `<img>` sits inside `<picture>` and uses `mix-blend-mode: multiply`. The image walker now checks the image before skipping the protected `<picture>` subtree, including pictures added after page load.
- Add regression coverage for existing and dynamically added picture products. Add an optional CPU profile capture to the isolated benchmark for investigating busy-page overhead. No new permissions or theme changes.

## 0.6.17

- Give native select options and optgroup labels an explicit dark surface and readable text while OLED Night is active. This fixes transparent options that Chrome painted on a white popup over a dark page, as seen on Glimbo.
- Recolor light ARIA menus and listboxes that open over an already dark page, including their text and dynamically added items. Existing dark cards and site accents keep their colors.
- Add Chrome and Firefox regression coverage for native, grouped, custom and late-opening dropdowns, plus style restoration when the extension is off. No new permissions or theme changes.

## 0.6.16

- Fix ordinary pages staying white since 0.6.15 because they load bot-detection scripts or mention captchas in inline data (for example 2captcha.com and sites behind Imperva, AWS WAF or Cloudflare bot management). A page is now treated as a full-page challenge only by markers that exist on the interstitial itself.
- Fix a challenge page being darkened when its only marker is a script near the end of the body; the check now runs again once the page has parsed. Pages whose challenge clears in place are darkened afterwards.
- Fix site components left undarkened because their class or id contains "captcha" or "challenge": login and sign-up forms wrapped in a "captcha" container, and frames whose query or hash mentions a challenge. Only real provider widgets (Turnstile, reCAPTCHA, hCaptcha, Arkose, GeeTest, HUMAN/PerimeterX, AWS WAF, Friendly Captcha, DataDome, Kasada) and captcha containers without a form of their own are left alone.
- Skip bot-check matching while walking subtrees that hold no widget.
- Add regression coverage for each case. No new permissions.

## 0.6.15

- Fix Cloudflare Turnstile and other human-verification checks failing while OLED Night is on. The experimental "reach inside locked web components" option replaced the page's own `attachShadow` function and forced closed components open, in every frame including verification frames; bot checks detect that as tampering. Closed components are now read through the extension-only API (`chrome.dom.openOrClosedShadowRoot` / `openOrClosedShadowRoot` in Firefox), so no page function is changed and closed components stay closed to the page. Any page script registered by an earlier version is removed.
- Leave every verification provider alone, not just Cloudflare: Turnstile, reCAPTCHA, hCaptcha, Arkose/FunCaptcha, DataDome, HUMAN/PerimeterX, GeeTest, AWS WAF, Friendly Captcha, MTCaptcha and generic captcha/challenge widgets. Their frames get no content script (`exclude_matches` plus a URL backstop, including script-built frames inside a widget), their in-page containers are never recolored or marked, closed components holding them are skipped, and whole-page challenges ("Just a moment...") are not darkened.
- Add Chrome and Firefox regression coverage: page `attachShadow` stays native with the option on and off, closed roots stay closed, Turnstile/hCaptcha/reCAPTCHA/PerimeterX-style widgets stay untouched while the rest of the page darkens, and a full-page challenge is left alone. No new permissions.

## 0.6.14

- Fix input lag on large pages, measured on Discord: typing, hovering, focus moves and keyboard/mouse switches no longer restyle the whole document. Applies to every site.
- Re-read original colors by switching off only the overrides being checked, instead of whole subtrees; pseudo-element and page-background checks use their own narrow switches. Subtree switches remain where inherited text colors require them.
- Recheck only elements whose hover/focus state changed right away; other ancestors are rechecked once interaction pauses, so `:has()` and similar rules still apply.
- Page polarity checks no longer switch off the forced dark color scheme unless the page background depends on it (for example `light-dark()`).
- Simpler, accurate popup: one status line says what the page is actually doing, and why when it's off (site switch, All sites, schedule, system light mode, Figma). Tabs opened before an update get a Reload button instead of "Not active". Pages where the browser blocks extensions say so.
- Brightness and contrast appear only when they affect the page. On already-dark sites the popup explains they need full recolor and offers it. The Mode menu no longer repeats On/Off. Reset appears only when a site has its own settings. The Chrome theme link opens the store listing and is hidden in Firefox.
- The popup now covers only the current site. Default appearance, brightness, contrast and image dimming moved to Settings, under Defaults.
- Settings: the site list is collapsed with a count, uses the popup's mode names, and each site has Reset. The popup no longer saves image dimming that matches the default. The shortcut only acts on websites, not browser pages such as the Extensions page.
- Add Chrome regression coverage for scoped rechecks, theme classes with page transitions, `:has()` after typing, color-scheme-dependent pages, every popup control and status, and the Settings defaults and site list. No new permissions or theme changes. (0.6.13 was an unreleased test build.)

## 0.6.12

- Keep Amazon accordion arrows, delivery-dialog close icons and show-more chevrons visible on dark surfaces.
- Limit sprite recoloring to known monochrome controls; preserve other icons and images and restore original styling when disabled.
- Add Chrome and Firefox regression coverage. No new observers, permissions or theme changes.

## 0.6.11

- Combine interaction and mutation updates in one pre-paint batch; remove overlapping subtree work.
- Skip transform/opacity-only inline animation updates while detecting changed page declarations, inherited custom properties and overwritten overrides.
- Share bounded pure surface mappings for repeated colors, gradients, shadows and masks. Element styles remain freshly measured when needed.
- Recheck pages when stylesheets are inserted, edited, removed or loaded; retain global theme-change handling.
- Cancel queued work when disabled and add Chrome/Firefox efficiency and correctness regressions.
- Keep optimizations automatic; no speed/accuracy toggle or new permissions. Theme unchanged at 1.0.2.

## 0.6.10

- Bound and reuse pure color conversions to reduce repeated CPU work without caching stale element styles.

- Process pending color changes before the next paint instead of waiting for idle time, reducing flashes in newly loaded sections.
- Restore field overrides after frameworks replace inline styles (Maps-style dark text on black).
- Keep highlighted rows readable when sites use more-specific important CSS (FlightAware and Amazon).
- Separate current-site controls from global defaults, add a site switch, clarify slider effects and retain all rapid slider changes when saving.
- Leave Figma native by default and protect identifiable color pickers/swatches.
- Validate imported settings and diagnose field contrast without including field contents.
- Audit extension behavior, privacy, performance and theme palette; theme remains 1.0.2.

## 0.6.9
- Recheck CSS-only hover, focus, active and field states across sites, including transparent dropdown rows and open shadow components. Interaction updates run before the next paint and stay scoped to the affected control and its ancestors.
- Keep explicit field text-fill, caret and placeholder colors readable. Native autofill gets a dark inset surface and readable text without changing field values or focus outlines.
- Add cross-browser focus/blur and field regressions, plus Chrome real-pointer and browser-forced autofill-state coverage. Saved credentials are not needed for these tests.

## 0.6.8
- Gmail's trimmed-content ellipsis is visible on dark backgrounds. Compact dark/mixed-color logos gain contrast without inverting their brand colors, including named logo assets behind image proxies.
- Selected dropdown options stay readable when a site's important background rule loads after OLED Night (including Reddit Ads).
- Recolor dropdown state changes driven by ARIA selection/checking and component state attributes.
- Added Chrome and Firefox regression coverage for dropdown selection and restoring original colors when disabled.

## 0.6.7
- Added a Firefox desktop preview package, native Firefox API support, and Firefox-specific settings instructions.
- Added Firefox runtime regression tests and packaging to CI. Mozilla signing is still pending.

## 0.6.6
- Apple sign-in fields keep readable text and password dots on black, including autofill and focus states.
- Reddit Enhancement Suite's floating account toolbar now matches the dark page, with visible icons.

## 0.6.5
- Icons drawn through masks (like App Store Connect's logo and info icons) and text painted by its background now turn light instead of disappearing or blowing out.
- Charts that add shapes after they first draw (Google Ads' shaded date band) get those shapes darkened too.
- Turning the main switch on also clears an "Off" on the current site, and the popup says when a site setting is overriding the switch.

## 0.6.4
- Relicensed from MIT to GPL-3.0: copies and modified versions that are shared or sold must stay open source. The license file now ships inside the zip.

## 0.6.3
- "Report a broken site" also lists each embedded frame and whether it was darkened (origin only, never its address or content).
- Clearer popup message on pages Chrome keeps extensions off (chrome:// pages, the Chrome Web Store).

## 0.6.2
- Settings page and popup link to the companion OLED Night Chrome theme.
- Amazon and other shops: product photos no longer turn into black squares. The "multiply" blend they use to hide white photo backgrounds is switched off where the page goes black.
- Dark, transparent logos and wordmarks (like Wikipedia's) are flipped to light so they stay visible. Colored logos and photos are left alone.
- Heavy pages start darkening as soon as the page body appears instead of after the whole page loads, so there's less white flash on big sites.
- The popup shows the version number. A companion Chrome theme ships as its own download.

## 0.6.1
- Gmail: unread emails get a blue edge and full-brightness text, and read emails are dimmed, so they're easy to tell apart.

## 0.6.0
- Per-site modes: automatic, full recolor, deepen blacks only, invert (canvas apps), off.
- Per-site brightness, contrast and image dimming, all applied live.
- Schedule, Alt+Shift+D shortcut, settings export and import, and a "Report a broken site" button.
- Dark scrollbars and text selection. An experimental option reaches inside locked web components.

## 0.5.x
- Charts and graphs: pale area fills and gradients go dark, and colored lines keep their color.
- No more light flashes from sites' color animations.
- Already-dark sites only get their darkest greys pushed to true black.
- Frames and chat widgets are darkened, with no white flash on load.
- Text keeps primary, secondary and muted emphasis. Dark icons are brightened. Colored borders keep their color. Pale tints become subtle dark tints.

## 0.4.0
- The sliders are about 7× faster (no re-scan while dragging). Brightness now runs 40–100 and contrast 0–100.

## 0.3.x
- Web components (Apple Ads and similar dashboards) and modern CSS color formats (Ralphs and similar sites).
- A rewrite for speed: no more lag on Gmail and ChatGPT.
- White gradients and glows around chats are gone. Text is only lightened when the background behind it is actually dark.
