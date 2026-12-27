import { Button, Dialog, HStack, Text, ToggleButton, Tooltip, useAnnounce, VStack } from "@astryxdesign/core";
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
  /** Large beside the large buttons of a product's page. */
  size?: "md" | "lg";
  /** Start with the take-back confirmation open (tests). */
  confirmOpen?: boolean;
}

/**
 * The only vote state a person ever sees: Vote or Sealed (never a count). Off = Vote, on = Sealed with a padlock,
 * disabled = locked after 22:00 PT. A signed-out visitor goes to sign-in. Taking a vote back asks first.
 */
export function VoteButton({ state, signInHref, onVote, onTakeBack, size = "md", confirmOpen = false }: VoteButtonProps) {
  const [confirming, setConfirming] = useState(confirmOpen);
  const announce = useAnnounce();
  if (state === "signed_out") return <Button label="Vote" href={signInHref} variant="primary" size={size} />;
  const voted = state === "voted";
  const toggle = (
    <ToggleButton
      className={voted ? undefined : "voto-cast"}
      label={voted ? "Sealed" : "Vote"}
      icon={voted ? <LockIcon /> : undefined}
      size={size}
      isPressed={voted}
      isDisabled={state === "locked"}
      onPressedChange={(next) => {
        if (next) {
          announce("Vote sealed. It opens with all others after the day ends.");
          return onVote?.();
        }
        setConfirming(true);
      }}
    />
  );
  return (
    <>
      {voted ? <Tooltip content="Sealed: nobody sees it until the day ends. Press to take it back.">{toggle}</Tooltip> : toggle}
      {confirming ? (
      <Dialog isOpen={confirming} onOpenChange={setConfirming} width={360} aria-label="Take your vote back">
        <VStack gap={4}>
          <Text weight="bold">Take your vote back?</Text>
          <Text color="secondary">You can vote again until votes lock at 22:00 Pacific Time.</Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Take it back" onClick={() => { setConfirming(false); announce("Vote taken back."); void onTakeBack?.(); }} />
            <Button label="Keep my vote" variant="secondary" onClick={() => setConfirming(false)} />
          </HStack>
        </VStack>
      </Dialog>
      ) : null}
    </>
  );
}
