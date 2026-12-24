import * as Haptics from "expo-haptics";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { Chip } from "~/components/ui";
import { colors, radius, space, type } from "~/lib/theme";

export const hourName = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString("en-CA", { hour: "numeric" });

/** The week along the top and that day's hours below. Shared by booking a shoveler and posting a job. */
export function DayTimePicker({ days, day, hours, hour, onDay, onHour }: { days: Date[]; day: number; hours: number[]; hour: number | null; onDay: (day: number) => void; onHour: (hour: number) => void }) {
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.strip}>
        {days.map((d, i) => {
          const on = day === i;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${i === 0 ? "Today, " : ""}${d.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}`}
              onPress={() => { void Haptics.selectionAsync(); onDay(i); }}
              style={({ pressed }) => [styles.day, on && { backgroundColor: colors.ink }, pressed && { opacity: 0.7 }]}
            >
              <Text style={{ fontSize: 13, color: on ? colors.surface : colors.muted, fontWeight: "600" }}>{i === 0 ? "Today" : d.toLocaleDateString("en-CA", { weekday: "short" })}</Text>
              <Text style={{ fontSize: 18, fontWeight: "800", color: on ? colors.surface : colors.ink }}>{d.getDate()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {hours.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.strip}>
          {hours.map((h) => <Chip key={h} label={hourName(h)} selected={hour === h} onPress={() => onHour(h)} />)}
        </ScrollView>
      ) : (
        <Text style={type.caption}>No times left today. Choose another day.</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  strip: { gap: space.sm },
  day: { minWidth: 54, paddingVertical: 6, borderRadius: radius.md, borderCurve: "continuous", alignItems: "center", backgroundColor: colors.surfaceAlt },
});
