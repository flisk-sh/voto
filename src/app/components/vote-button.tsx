import { Button, Dialog, HStack, Text, ToggleButton, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { LockIcon } from "./icons";

export type VoteState = "vote" | "voted" | "locked" | "signed_out";

export interface VoteButtonProps {
  state: VoteState;
  /** Sign-in address for a signed-out visitor; they come back to where they were (AC-06). */
  signInHref: string;
  /** Casts the vote. Resolves when the server has answered. */
  onVote?: () => void | Promise<void>;
  onTakeBack?: () => void | Promise<void>;
  /** Start with the take-back confirmation open (tests). */
  confirmOpen?: boolean;
}

/**
 * The only vote state a person ever sees: Vote or Sealed (never a count). Off = Vote, on = Sealed with a padlock,
 * disabled = locked after 22:00 PT. A signed-out visitor goes to sign-in. Taking a vote back asks first.
 */
export function VoteButton({ state, signInHref, onVote, onTakeBack, confirmOpen = false }: VoteButtonProps) {
  const [confirming, setConfirming] = useState(confirmOpen);
  if (state === "signed_out") return <Button label="Vote" href={signInHref} variant="primary" />;
  const voted = state === "voted";
  return (
    <>
      <ToggleButton
        label={voted ? "Sealed" : "Vote"}
        icon={voted ? <LockIcon /> : undefined}
        isPressed={voted}
        isDisabled={state === "locked"}
        onPressedChange={(next) => (next ? onVote?.() : setConfirming(true))}
      />
      {confirming ? (
      <Dialog isOpen={confirming} onOpenChange={setConfirming} width={360} aria-label="Take your vote back">
        <VStack gap={4}>
          <Text weight="bold">Take your vote back?</Text>
          <Text color="secondary">You can vote again until votes lock at 22:00 Pacific Time.</Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Take it back" onClick={() => { setConfirming(false); void onTakeBack?.(); }} />
            <Button label="Keep my vote" variant="secondary" onClick={() => setConfirming(false)} />
          </HStack>
        </VStack>
      </Dialog>
      ) : null}
    </>
  );
}
