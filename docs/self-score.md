# Internal self-score

24 Dec 2026, after the Round 1 fixes. To be redone before the deadline. Target: every row 9.0 or more.

| Zama criterion | Score / 10 | Why | What is missing |
| --- | --- | --- | --- |
| Use case | 8.8 | Netting secret books needs FHE, and removing it breaks the product. The saving is tied to published CLS and Sardex figures | An outside company or DAO confirming the pain |
| Confidentiality design | 9.3 | Amounts and direction hidden, sealed totals on request, a scoped auditor view, minimum of 4 companies, every known leak written down | An outside review |
| Functionality | 8.0 | The full cycle ran live on the first contract. The auditor view, refused cycle and expired cycle pass locally | Those three live on the new contract, which waits for Zama's testnet to decrypt again. An outside tester |
| UX | 8.7 | Demo without a wallet, one-click zeros, steps survive a reload, no accessibility violations found by axe | An outside tester, a check on a real slow phone |
| Mainnet readiness | 8.7 | 60 tests, full line coverage, Slither run, pinned versions, security headers, a mainnet swap table | Verified source on BscScan, outside review, the bond against griefing |

Not ready to submit: no video, no X thread, no outside tester.
