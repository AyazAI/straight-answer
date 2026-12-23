# Straight Answer

**Drop in a spreadsheet. Get an AI you run with a ruler.**

![A ruler laid across a printed chart reads off the weight of a penguin from its flipper length and its kind](demo.gif)

Straight Answer learns from your rows and prints what it learned as one page of scales. Lay a ruler across the page and read the prediction where it crosses the red line. Then it tests the page on rows it never saw and prints that score too. If the chart is no better than giving the same answer every time, it gets stamped NO STRAIGHT ANSWER.

**[Try it](https://ayazai.github.io/straight-answer/)**. Nothing to install, no account, no API key. Your spreadsheet stays in the browser tab.

A chart like this is called a nomogram. Engineers used them for about a century before pocket calculators. The difference here is that nobody gives it a formula. It works out where every tick goes from your data.

## Make one

1. Open a CSV, drop one on the page, or paste cells straight from a spreadsheet. The first row must be column names.
2. Pick the column it should answer. It can be a number, or a yes/no (then you get a chance in percent).
3. Untick anything you won't know when you need the answer.
4. Click any name on the sheet to change it, then print. A4, US Letter or a pocket card. Print at 100% or shrink it, both work: a straight line stays straight.

You need at least 30 rows, and a few hundred is better. With two clues you lay the ruler once. With three you lay it twice, which is more accurate if the third clue matters.

It also runs **backwards**. Start from the answer you want, line the ruler up with the clue you can't change, and read the other clue.

On screen, drag the round marks to move the ruler. "Try a hidden row" shows the ruler's answer next to the real one. "Copy link" shares the chart: the link holds the ticks, the words and the score, but none of your rows.

## How well it does

Average miss on hidden rows, so smaller is better:

| Example | Clues it picked | Paper chart | Same guess every time |
|---|---|---|---|
| Weight of a penguin | flipper length, kind* | 299 g | 597 g |
| New York taxi ride | miles, hour | 3.3 min | 7.3 min |
| Price of a diamond (old prices) | carats, clarity, color | $383 | $2,684 |
| Fuel use of a 1970s car | weight, model year | 2.2 mpg | 7.2 mpg |
| Restaurant tip | bill, who pays | 4.5% | 4.3% (no straight answer) |

*Chosen by hand for this example, because they are easy to explain. Left alone it picks kind and sex, and misses by 245 g.

How much does paper cost you? Here is the same test against gradient boosting (scikit-learn, 150 rounds) and a plain linear regression, given the same clues. Middle score of 8 random splits, not the same 8 for paper as for the other two:

| | Paper | Gradient boosting | Linear regression |
|---|---|---|---|
| Penguin | 301 g | 305 g | 303 g |
| Taxi | 3.57 min | 3.62 min | 4.58 min |
| Diamond | $397 | $364 | $832 |
| Car | 1.99 mpg | 2.14 mpg | 2.59 mpg |

With so few clues there isn't much left for a bigger model to find. Give gradient boosting every column and it does better on most of these: 240 g for the penguin and $346 for the diamond.

Those scores assume a perfect ruler. If your hand slips by about half a millimetre at every mark on A4, the one-lay charts barely change. The diamond chart, with two lays and a very squeezed price scale, goes from $383 to about $445.

## How it works

- **Hide first.** 3 rows in 10 are set aside before anything else happens. Identical rows stay together, so a hidden row can't have a twin in the learning pile. If your rows are in time order, choose "the last 3 in 10".
- **Learn the ticks.** Each clue gets a scale made of short stretches, and learning sets the length of each stretch. Lengths can't be negative, so ticks never cross. Neighbouring stretches are pulled towards similar scales, so the curve stays smooth. A clue that goes up and then down, like the hour of the day, becomes a few named bands. This is an additive model, an old and simple kind of machine learning.
- **Pick the clues.** It tries the pairs of columns, practises on the learning rows (five-fold cross-validation) and keeps the best pair. It decides the same way whether the answer should be on an ordinary or a logarithmic scale.
- **Turn it into geometry.** On three upright lines, a straight line across the outer two crosses the middle one at a weighted average of the two heights. Stretch the scales to match the spacing and that average becomes a sum. So the ruler does the adding.
- **Test the drawing.** The score comes from laying the ruler for every hidden row and reading where it crosses, not from the formula.
- **Give or take.** The short red bar is measured while practising: 8 in 10 answers should land within that length of the ruler. On the hidden rows of the four working examples it was between 72% and 81% on the first split, and between 80% and 83% in the middle of 8 splits.
- **Stamp.** STRAIGHT ANSWER means it beat "always give the middle answer" by more than luck should allow, and by at least 5%. Small tables must also come out ahead in 8 of 10 other tries. In a test with 150 tables of random noise, none got the stamp.

If you keep changing settings until the score looks good, the score stops being a fair test. That is true of every tool like this.

## What it can't do

It adds clues up. If one clue changes what another one means, the chart misses that (multiplying is fine, because of the logarithmic scale). It also only knows the range of values it was shown, so the scales stop there.

## Please don't

Don't use it for health, hiring, lending, policing or anything where a wrong answer hurts someone. Doctors do use nomograms, but those are checked in ways this page doesn't do. If the column names look like one of those topics, the stamp changes to FOR LEARNING ONLY, but that check only looks at words and will miss things.

## Run it yourself

Download the folder and open `index.html`. To run the checks, use Node 18 or later: `node test/test.js`.

| File | What it does |
|---|---|
| `brain.js` | reads the table, learns the ticks, lays the ruler, tests it. Also works on its own in Node |
| `sheet.js` | draws the printed sheet |
| `page.js`, `style.css`, `index.html` | the page |
| `packed.js` | the examples and the font in one file, made by `tools/pack.js` |
| `tools/film.js` | films the demo |

Tested in Chrome, at computer and phone sizes, and printed to PDF. Not yet tried in Safari or Firefox, or with a real printer and a real ruler.

## Related work

- [Necronomogram](https://github.com/mtahakeles/necronomogram) is the closest. It also turns a CSV into a printable ruler chart in the browser, for clinical models with up to six predictors, and measures how far a human reader drifts. It fits a linear or logistic regression, so each scale is evenly spaced. Straight Answer learns the spacing, picks the clues, and scores the chart on hidden rows.
- [simpleNomo](https://pypi.org/project/simpleNomo/) (Python) draws a nomogram from the coefficients of a logistic regression you already have.
- [PyNomo](https://pypi.org/project/pynomo/) and [Nomograms.jl](https://github.com/mthelm85/Nomograms.jl) build beautiful nomograms from formulas.
- [rmlnomogram](https://arxiv.org/abs/2501.05772v1) (R) draws nomograms that explain a machine learning model.

## Credits

Code: MIT. The lettering is a trimmed and renamed copy of [Routed Gothic](https://github.com/dse/routed-gothic) by Darren Embry, SIL Open Font License (`font/OFL.md`). It imitates the lettering guides used on old engineering drawings.

Data, trimmed to the columns and rows used here: penguins from [palmerpenguins](https://github.com/allisonhorst/palmerpenguins), CC0, collected by Kristen Gorman and Palmer Station LTER. Diamonds from [ggplot2](https://github.com/tidyverse/ggplot2). Taxi rides from the New York City TLC, cars from the UCI Auto MPG data, and tips from Bryant and Smith's *Practical Data Analysis*, all by way of [seaborn-data](https://github.com/mwaskom/seaborn-data).
