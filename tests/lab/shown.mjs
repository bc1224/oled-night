import {readFileSync} from 'node:fs';

// Makes getComputedStyle, in the test page only, answer with the color on the screen.
export const SHOWN_COLORS=`(()=>{${readFileSync(new URL('../../docs/lab/shown.js',import.meta.url),'utf8')}
window.getComputedStyle=OLEDShownColors(window);
})();`;
