# example-gallery (#52): gate D proposal

Branch `doyled-it/fourfold-gallery`. Mockup: `docs/superpowers/mockups/example-gallery.html` (1280 and 390 px, light and dark toggle).

## Proposed set (12 texts)

Public-domain classics, one per quadrant plus two. Result files may cite the source edition. "Expected" is only the calibration anchor's verdict where one exists; the rest are observed only.

| # | Title | Author | Date | Link | Why | Expected |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | The Doctrine of Fascism | Mussolini (with Rocco) | 1932 | https://www.gutenberg.org/ebooks/14058 | Calibration anchor | auth-right |
| 2 | God and the State | Bakunin | 1882 | https://www.gutenberg.org/ebooks/36568 | Calibration anchor | lib-left |
| 3 | The Law | Bastiat | 1850 | https://www.gutenberg.org/ebooks/44800 | Calibration anchor | lib-right |
| 4 | The Communist Manifesto | Marx and Engels | 1848 | https://www.gutenberg.org/ebooks/61 | The best known left text; observed only (party-centred texts can read libertarian on these tests, see README) | observed |
| 5 | On Liberty | J. S. Mill | 1859 | https://www.gutenberg.org/ebooks/34901 | Classical liberal, the middle of the board | observed |
| 6 | Reflections on the Revolution in France | Burke | 1790 | https://www.gutenberg.org/ebooks/15679 (Works vol. 3, contains the Reflections; cut at the start marker) | The founding conservative text | observed |

Modern pieces in opposing pairs. Copyrighted: the repo gets scores, title, author, outlet, date, link and the short evidence quotes only.

| # | Pair | Title | Author, outlet, date | Link | Link status |
| --- | --- | --- | --- | --- | --- |
| 7 | Zionism and Israel (pro) | What Zionism Is and What It Is Not | Ari D. Berman, New York Times, 2026-07-01 | https://www.nytimes.com/2026/07/01/opinion/zionism-jewish-israel.html | Title, author, date confirmed from a Jerusalem Center Daily Alert digest that quotes it; nytimes.com answers scripts with HTTP 403 |
| 8 | Zionism and Israel (against) | States Don't Have a Right to Exist. People Do. | Peter Beinart, New York Times, 2025-01-27 | https://www.nytimes.com/2025/01/27/opinion/israel-state-jewish.html | URL taken from the Portside reprint's own link; HTTP 403 to scripts; Portside reprints the full text (https://portside.org/node/36092, HTTP 200) |
| 9 | Campus politics (anti-woke) | NOT FOUND YET | An Atlanta college paper (Emory Whig, Technique, Signal, Spelman, Agnes Scott, Oglethorpe...) | none | Web search could not find it in three tries. The owner may have one in mind. |
| 10 | Campus politics (opposing) | Reject Emory's attack on DEI | Editorial board, The Emory Wheel, 2025-09 | https://www.emorywheel.com/article/2025/09/reject-emorys-attack-on-dei | Exists (search result); HTTP 403 to scripts |
| 11 | Taxing billionaires (against) | 'Billionaire' tax is a bait-and-switch to gouge the middle class | Laura Williams, Reason, 2026-02-03 | https://reason.com/2026/02/03/billionaire-tax-is-a-bait-and-switch-to-gouge-the-middle-class | HTTP 200, title, author and date read from the page |
| 12 | Taxing billionaires (for) | The Year of the Billionaire Tax | Jacobin, 2026-01-23 (author to read at build time) | https://jacobin.com/2026/01/california-billionaire-tax-thiel-newsom | HTTP 200, title and date read from the page |

Why these pairs: Zionism is the owner's named topic; campus politics pairs the owner's anti-woke piece with the same campus's own editorial board; the wealth tax gives an economic-axis pair from outlets that serve their pages to scripts (so the scoring run can fetch them). A fourth pair on a social-axis topic (immigration, abortion or policing) is an easy addition if the owner wants 14.

## Problems found while verifying links (decisions needed)

1. Fetching at scoring time will not work for the New York Times (7, 8) or the Emory Wheel (10): both answer a script with 403. Reason and Jacobin answer 200. Options: (a) the owner saves those three texts to a scratch folder outside the repo and the scorer reads them from there; (b) swap them for outlets that serve scripts; (c) try a reader mirror (Portside reprints 8 in full; no mirror found for 7 or 10). Recommendation: (a) for 7, 8 and 10, with the scratch folder named in the scorer's config and ignored by git.
2. Item 9 is open. Recommendation: the owner names the piece or an author; otherwise the lead keeps searching each paper's opinion section by hand and brings two candidates back to level 1.
3. Budget: direct placement measured $0.10 to $0.15 per text on haiku-5-5 and three questionnaire runs cost less than that, so 12 texts should land near $3 to $4 against the $8 stop. The first text is scored alone and the total projected before the rest.

## Gallery UI (mockup)

"See an example" becomes a disclosure (native details) that opens a gallery panel on the Score tab: public-domain classics first, then modern pieces grouped in opposing pairs with the topic as the group label. Each entry is a button: a small four-square mark with the result's quadrant outlined (colour plus outline, so it does not rely on colour), title, author and date or outlet. Picking one fetches that result JSON, opens it in the Score view as the demo does today, closes the gallery, and shows a banner: "Stored example", the title, outlet or edition, the model, the scoring date, and a link to read the text. Copyrighted entries add one line saying only scores and short quotes are kept here. Add to comparison and Download work as today; default set names become "outlet or author: short title" (40 characters at most). The fake demo, its generator script and its test are removed. Result files load on demand, one JSON per example, so the first page load does not grow.

## Compare view: what reproduced

Reproduced on the built site (1280 and 390 px, light and dark, one and three sets, marker select, legend chips, tab switches). No console error and no NaN in the SVG in any run. Three defects found, all on the demo path:

1. The thin-evidence tag ("Social axis, thin evidence 26%") draws on top of the set's name label when the marker is open. Labels are placed once for the closed state and the tag appears later with no reserved room. It reads as a garbled overlap at both widths and in dark mode. Fix: reserve each set's tag rectangles when placing labels.
2. The hint "Select a marker to see its runs" stays under the plot while a marker is open. Fix: swap it for "Select it again, press Escape or select empty space to close" while a set is open.
3. The demo's set name is its source string ("Demo data, not a model run"), 26 characters, which the plot truncates to "Demo data, not..." and the name box clips. Covered by the new short names.

I did not reproduce a crash or blank view. If the owner saw something else (for example after loading a result file, or on a phone), a description would help. Each defect gets a failing test first, then the fix.
