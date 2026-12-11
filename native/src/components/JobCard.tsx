import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { jobDisplayPrice } from "@/lib/marketplacePricing";
import { SERVICE_LABELS, type Job } from "@/lib/types";
import { orderActionNeeded, orderLabel, orderNumber, scheduleText, terminalOrderDateText } from "@/lib/workOrders";
import { personName, type Person } from "~/lib/data";
import { money } from "~/lib/format";
import { Card, radius, space, Txt, useAccessibilityText, useTheme } from "~/design";
import { OrderProgress } from "./OrderProgress";
import { Avatar, Badge, Icon, type Tone } from "./ui";

export function statusTone(job: Job, uid: string): Tone {
  if (orderActionNeeded(job, uid)) return "orange";
  if (job.status === "completed") return "green";
  if (job.status === "cancelled") return "red";
  if (job.status === "en-route" || job.status === "in-progress") return "blue";
  return "gray";
}

/** One work order in a list: a solid card (content is never glass). Stacks at the accessibility text sizes. */
export function JobCard({ job, uid, other }: { job: Job; uid: string; other?: Person }) {
  const router = useRouter();
  const { color } = useTheme();
  const stacked = useAccessibilityText();
  const action = orderActionNeeded(job, uid);
  const services = (job.serviceTypes || []).map((s) => SERVICE_LABELS[s] || s).join(" · ");
  const open = !["completed", "cancelled"].includes(job.status);
  const name = personName(other);
  const price = money(jobDisplayPrice(job, job.operatorId === uid));
  return (
    <Card onPress={() => router.push(`/job/${job.id}`)} accessibilityLabel={`${name}, ${price}. ${services || "Snow clearing"}, order ${orderNumber(job)}. ${action || orderLabel(job)}`} elevation="level1" style={{ gap: space.md, padding: space.xl, borderRadius: radius.xl }}>
      <View style={[{ flexDirection: "row", alignItems: "center", gap: space.md }, stacked && { alignItems: "flex-start" }]}>
        <Avatar uri={other?.logoUrl || other?.avatar} name={name} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="title3" numberOfLines={stacked ? undefined : 2}>{name}</Txt>
          <Txt variant="subhead" color="textSecondary">{services || "Snow clearing"} · #{orderNumber(job)}</Txt>
          {stacked ? <Txt variant="metricSmall">{price}</Txt> : null}
        </View>
        {stacked ? null : <Txt variant="metricSmall">{price}</Txt>}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
        <Icon name="calendar" size={16} color={color.textSecondary} />
        <Txt variant="subhead" color="textSecondary" style={{ flex: 1, minWidth: 160 }}>{terminalOrderDateText(job) || scheduleText(job)}</Txt>
        {/* Open orders say their status in the progress line below; a second label here only gets cut off. */}
        {open ? null : <Badge label={orderLabel(job)} tone={statusTone(job, uid)} />}
      </View>
      {open ? <OrderProgress job={job} operator={job.operatorId === uid} /> : null}
      {action ? (
        <View style={[styles.action, { backgroundColor: color.warningSoft }]}>
          <Icon name="exclamationmark.circle.fill" size={18} color={color.warning} />
          <Txt variant="headline" color="warning" style={{ flex: 1 }}>{action}</Txt>
          <Icon name="chevron.right" size={13} color={color.warning} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  action: { flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: radius.sm, borderCurve: "continuous", paddingHorizontal: space.md, paddingVertical: 11 },
});
