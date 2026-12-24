import { BaseError, decodeErrorResult, type Hex } from "viem";
import { abi } from "./chain";

const MESSAGES: Record<string, string> = {
  OnlyCounterpartyCanConfirm: "Only the other side can confirm this entry.",
  NotPartyToEntry: "This account is not one of the two sides of that entry.",
  DuplicatePair: "This pair already has an entry in this cycle.",
  SelfPair: "Choose another company, not your own.",
  EntryNotOpen: "This entry is no longer open.",
  NotParticipant: "Join the cycle first.",
  AlreadyParticipant: "This account already joined.",
  NotInvited: "This account was not invited to the cycle.",
  DeadlinePassed: "The deadline for this step has passed.",
  TooEarly: "It is too early for this step. Before the deadline only the operator can move the cycle on.",
  DepositMissing: "Every company has to deposit first. A company that owes nothing deposits an encrypted zero.",
  InvalidParticipantCount: "A cycle needs 3 to 20 companies.",
  DuplicateInvite: "An address is listed twice.",
  WrongPhase: "The cycle is in a different step now. The page will update in a moment.",
  NothingToWithdraw: "This account has no deposit to take back.",
  MatchUnresolved: "Open the pending match checks first.",
  TooManyProposals: "This account filed too many entries in this cycle.",
};

export function explainContractError(error: unknown): { name: string; message: string } {
  const failure = error as Error & { shortMessage?: string; code?: number };
  if (failure?.name === "SigningRejectedError" || (error instanceof BaseError && error.walk((e) => (e as { code?: number }).code === 4001))) {
    return { name: "Rejected", message: "You declined the request in your wallet. Nothing was sent." };
  }
  if (error instanceof BaseError) {
    const carrier = error.walk((e) => {
      const data = (e as { data?: unknown }).data;
      return typeof data === "string" || typeof (e as { raw?: unknown }).raw === "string";
    }) as { data?: unknown; raw?: Hex } | null;
    const data = (typeof carrier?.data === "string" ? carrier.data : carrier?.raw) as Hex | undefined;
    if (data && data.length >= 10) {
      try {
        const { errorName } = decodeErrorResult({ abi, data });
        return { name: errorName, message: MESSAGES[errorName] ?? `The contract refused: ${errorName}.` };
      } catch {
        // not one of Scritta's own errors
      }
    }
    if (/insufficient funds|exceeds the balance/i.test(error.message)) {
      return { name: "NoGas", message: "This account needs a little test BNB (tBNB) for gas." };
    }
  }
  return { name: failure?.name ?? "Error", message: failure?.shortMessage ?? failure?.message ?? "Something went wrong." };
}
