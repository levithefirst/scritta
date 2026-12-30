# Internal self-score

Final Judging Round 4. This is our own internal review in four roles, not a score from the hackathon's judges.

**Weighted median: 9.48 / 10**

| Role | Score |
| --- | --- |
| Promptah | 9.355 |
| Sensei | 9.62 |
| Tester | 9.36 |
| Rival | 9.60 |

- Proof Sheet: 12 PASS, 0 GATED, 0 FAIL. P7, the demo video, is PASS: https://youtu.be/_-EvT781iE8
- P11, the public links, is PASS: [public repo](https://github.com/levithefirst/scritta), [HackQuest](https://www.hackquest.io/projects/Scritta), [X launch post](https://x.com/levithefirst/status/2137157022785081766), [demo video](https://youtu.be/_-EvT781iE8).
- Blockers found: 0 at runtime, 0 in the contracts, 0 in security. This is not an external audit.
- Target: every criterion 9.5 or more. Use case and Functionality are there. The other three are not yet.

| Zama criterion | Before Round 3 | After Round 3 | Round 4 median | What changed | What is still missing |
| --- | --- | --- | --- | --- | --- |
| Use case | 8.8 | 9.1 | 9.50 | Anyone can net their own 4-company loop in the browser. A dated, sourced case shows what open positions cost on-chain | An outside company or DAO confirming the pain |
| Confidentiality design | 9.3 | 9.4 | 9.46 | A one-bit proof replaces opening a net, zero-padding is on by default, a permanent grant needs a second yes, every new public bit is in the matrix | An outside review. Which companies take part stays visible |
| Functionality | 9.0 | 9.3 | 9.59 | Bond, threshold proof and an 8-company batched run are live, next to the full cycle and every exit. Our outside tester, Osin (@Sele122 on GitHub), confirmed the 3 live reads on a phone on 4G: PASS | An outside group playing a whole cycle |
| User experience | 8.7 | 9.1 | 9.48 | Stage bar with a clock and "who sees what" for every wait, retries without a click, receipts as PNG and JSON, a real 404. Osin found the live reads failing on 4G, and the retest after the fix passed | More outside testers, on other phones |
| Mainnet readiness | 8.7 | 9.2 | 9.43 | 82 tests (78 local + 4 fork), the bond, a guarded mainnet switch tested against the real 18-decimal tokens, a monitoring runbook. The source is an [exact creation and runtime match on Sourcify](https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656) | An independent audit, alarms that run on their own |

The scores are from Round 4. The Sourcify match and the public links came after it.
