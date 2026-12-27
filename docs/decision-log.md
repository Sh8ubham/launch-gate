# Decision log: Launch Gate

| Decision | Rejected option | Why | What would change it |
|---|---|---|---|
| Give a recommendation, not only a chart | A dashboard of eval metrics | The user's job is a launch decision | Users say the recommendation oversteps |
| Allow shipping to some groups | One overall yes or no | An average can pass while a group fails | Teams cannot launch by group |
| Ship only when the whole range is above the bar | Ship when the best estimate is above it | A best estimate above the bar can still be likely to miss it | Low-risk features may accept less certainty |
| One severe failure stops the launch | Count it as one more wrong answer | Harm is not offset by many good answers | A documented severity scale |
| Refuse to correct a judge close to guessing | Always show a number | The correction becomes unstable and misleading | None expected |
| One judge check for all groups | A separate check per group | Asks for far less labelling to get started | Evidence that the judge is worse in some languages. This is the biggest known limit |
| Run fully in the browser | Accounts and saved projects | Eval data can be sensitive, and no sign-up means faster trials | Teams ask to track launches over time |
