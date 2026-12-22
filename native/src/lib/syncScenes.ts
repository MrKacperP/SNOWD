import type { SymbolViewProps } from "expo-symbols";
import { jobDisplayPrice } from "@/lib/marketplacePricing";
import type { Job } from "@/lib/types";
import { orderNumber } from "@/lib/workOrders";
import type { Person } from "~/lib/data";
import { money } from "~/lib/format";

type Line = { icon: SymbolViewProps["name"]; text: string };

/** What the profile sync animation says. Every line has to be true from the first second to the last. */
export type SyncScene = {
  /** Covers the whole screen; otherwise it's a half sheet. */
  full?: boolean;
  /** Opens Stripe's card form on top of itself. */
  stripeForm?: boolean;
  /** Whose photo circles yours. Left out, it's the SNOWD penguin. */
  them?: { uri?: string; name: string };
  title: string;
  body: string;
  steps: { title: string; body: string }[];
  notes: Line[];
  done: { title: string; pill: string; rows: [string, string][] };
};

/** The half sheet for a work order's money and booking steps. Every other action just shows its button spinner. */
export function jobScene(key: string, job: Job, uid: string, other?: Person): SyncScene | null {
  const name = other?.businessName || other?.displayName || (job.operatorId === uid ? "your customer" : "your shoveler");
  const them = { uri: other?.logoUrl || other?.avatar, name };
  const amount = money(jobDisplayPrice(job, job.operatorId === uid));
  const order: [string, string] = ["Order", `#${orderNumber(job)}`];
  const body = "Hang tight, this usually takes a few seconds.";
  const stripe: Line = { icon: "lock.fill", text: "Stripe handles your card. SNOWD never sees the number." };

  if (key === "pay")
    return {
      stripeForm: true, them, body, title: `Paying ${name}`,
      steps: [
        { title: "Preparing secure checkout", body: `${amount} for order #${orderNumber(job)}` },
        { title: "Working with Stripe", body: "Your card details stay with them" },
        { title: "Matching it to your order", body: "Almost there" },
      ],
      notes: [stripe, { icon: "checkmark.shield.fill", text: "You’re only charged once the work is done." }],
      done: { title: "Payment authorized", pill: "Secured", rows: [["To", name], order, ["Amount", amount]] },
    };
  if (key === "pay-now")
    return {
      them, body, title: `Paying ${name}`,
      steps: [
        { title: "Charging your card", body: `${amount}, already authorized` },
        { title: "Working with Stripe", body: "Your card details stay with them" },
        { title: "Updating your order", body: "Almost there" },
      ],
      notes: [stripe, { icon: "doc.text.fill", text: "Your receipt goes to Payment history." }],
      done: { title: "Payment sent", pill: "Paid", rows: [["To", name], order, ["Amount", amount]] },
    };
  if (key === "accept")
    return {
      them, body, title: `Booking with ${name}`,
      steps: [
        { title: "Confirming the time", body: `Order #${orderNumber(job)}` },
        { title: "Updating the order", body: "For both of you" },
      ],
      notes: [],
      done: { title: "Booking confirmed", pill: "Booked", rows: [["With", name], order, ["Amount", amount]] },
    };
  if (key === "cash")
    return {
      them, body, title: "Recording the cash",
      steps: [
        { title: "Marking it as received", body: `${amount} from ${name}` },
        { title: "Updating the order", body: `Order #${orderNumber(job)}` },
      ],
      notes: [],
      done: { title: "Cash recorded", pill: "Paid", rows: [["From", name], order, ["Amount", amount]] },
    };
  return null;
}
