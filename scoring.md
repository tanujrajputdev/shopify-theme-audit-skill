# Scoring

The score starts at 100 and loses points once for each **check** that fails, however many places it fails in.

| Severity | Points | Meaning |
|---|---|---|
| Critical | 10 | Broken, unsafe or blocking for many visitors |
| High | 5 | A clear cost to speed, access or search |
| Medium | 2 | Worth fixing when you are nearby |
| Low | 1 | Housekeeping |

It cannot go below 0. There are no bonuses and no extra penalties.

| Score | Grade |
|---|---|
| 90 to 100 | A |
| 75 to 89 | B |
| 60 to 74 | C |
| 40 to 59 | D |
| 0 to 39 | F |

The report also gives two part scores, each starting from 100: **technical** (speed, access, security, apps) and **search** (SEO and AI search). Use the one that matches the question.

## What counts

- **Only what the scanner proves.** Every deduction has a file and line, or a page address. The same theme and the same version of this skill always give the same score.
- **Not counted:** anything under "Look at these by hand", your own judgement checks, and Shopify's Theme Check results. Theme Check is left out because not everyone has the Shopify CLI, and a score must not depend on that.

One loss per check keeps scores comparable between a small theme and a large one. It also means that fixing 49 of 50 images does not move the score. The number of places does move, and `--baseline` lists each one, so show that progress in the report.

## Comparing scores

Compare two scores only if they come from the same version and the same input. A score from theme files and a score from a live page measure different things. The scanner warns when they do not match. **Scores from versions before 2.5 cannot be compared with these.** They were worked out by hand, and counted several defects twice.

## Order of fixes

"Fix first" ranks by points, doubled if the problem affects the whole site, divided by effort (5 minutes, 15 minutes, 1 hour, half a day). Effort is a rough guess for a developer who knows the theme.
