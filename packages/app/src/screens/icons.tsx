import { Text, View } from "nsh";

export function MailIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 16, height: 12, left: 1, top: 3, borderRadius: 3 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 9,
          height: 1.5,
          borderRadius: 1,
          left: 2.5,
          top: 6,
          transform: "rotate(32deg)",
        }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 9,
          height: 1.5,
          borderRadius: 1,
          right: 2.5,
          top: 6,
          transform: "rotate(-32deg)",
        }}
      />
    </View>
  );
}

export function PinIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 11, height: 11, left: 3.5, top: 1, borderRadius: 8 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 4, height: 4, left: 7, top: 4.5, borderRadius: 3 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 7,
          height: 7,
          left: 5.5,
          top: 8.5,
          transform: "rotate(45deg)",
        }}
      />
    </View>
  );
}

export function ClockIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 16, height: 16, left: 1, top: 1, borderRadius: 9 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 1.5, height: 6, left: 8.25, top: 4, borderRadius: 1 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 5,
          height: 1.5,
          left: 8.25,
          top: 9,
          borderRadius: 1,
          transform: "rotate(28deg)",
          transformOrigin: "left center",
        }}
      />
    </View>
  );
}

export function UsersIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 6, height: 6, left: 6, top: 1, borderRadius: 4 }}
      />
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 12, height: 6, left: 3, top: 10, borderRadius: 8 }}
      />
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 4, height: 4, left: 1, top: 5, borderRadius: 3 }}
      />
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 4, height: 4, right: 1, top: 5, borderRadius: 3 }}
      />
    </View>
  );
}

export function GearIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 10, height: 10, left: 4, top: 4, borderRadius: 6 }}
      />
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 4, height: 4, left: 7, top: 7, borderRadius: 3 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 3, height: 2, left: 7.5, top: 0 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 3, height: 2, left: 7.5, bottom: 0 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 2, height: 3, left: 0, top: 7.5 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 2, height: 3, right: 0, top: 7.5 }}
      />
    </View>
  );
}

export function InfoIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 16, height: 16, left: 1, top: 1, borderRadius: 9 }}
      />
      <Text
        class="text-xs font-bold leading-none text-(--ink-2)"
        style={{ position: "absolute", left: 7, top: 3 }}
      >
        i
      </Text>
    </View>
  );
}

export function LogoutIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-l-[1.5px] border-t-[1.5px] border-b-[1.5px] border-(--pink-ink)"
        style={{ position: "absolute", width: 7, height: 14, left: 1, top: 2, borderRadius: 2 }}
      />
      <View
        class="bg-(--pink-ink)"
        style={{ position: "absolute", width: 10, height: 1.5, left: 6, top: 8, borderRadius: 1 }}
      />
      <View
        class="bg-(--pink-ink)"
        style={{
          position: "absolute",
          width: 6,
          height: 1.5,
          left: 10,
          top: 5.7,
          borderRadius: 1,
          transform: "rotate(45deg)",
        }}
      />
      <View
        class="bg-(--pink-ink)"
        style={{
          position: "absolute",
          width: 6,
          height: 1.5,
          left: 10,
          top: 10.3,
          borderRadius: 1,
          transform: "rotate(-45deg)",
        }}
      />
    </View>
  );
}

export function PencilIcon() {
  return (
    <View style={{ width: 14, height: 14, position: "relative" }}>
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 11,
          height: 1.8,
          borderRadius: 1,
          left: 1.5,
          top: 6.1,
          transform: "rotate(-45deg)",
        }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 4,
          height: 4,
          borderRadius: 1,
          left: 1.2,
          top: 8.8,
          transform: "rotate(-45deg)",
        }}
      />
    </View>
  );
}

export function CloseIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="bg-(--muted-foreground)"
        style={{
          position: "absolute",
          width: 16,
          height: 2,
          borderRadius: 1,
          left: 1,
          top: 8,
          transform: "rotate(45deg)",
        }}
      />
      <View
        class="bg-(--muted-foreground)"
        style={{
          position: "absolute",
          width: 16,
          height: 2,
          borderRadius: 1,
          left: 1,
          top: 8,
          transform: "rotate(-45deg)",
        }}
      />
    </View>
  );
}

export function SearchIcon() {
  return (
    <View style={{ width: 16, height: 16, position: "relative" }}>
      <View
        class="border border-(--muted-foreground)"
        style={{ position: "absolute", width: 11, height: 11, borderRadius: 6, left: 1, top: 1 }}
      />
      <View
        class="bg-(--muted-foreground)"
        style={{
          position: "absolute",
          width: 6,
          height: 1.8,
          borderRadius: 1,
          left: 10,
          top: 12,
          transform: "rotate(45deg)",
        }}
      />
    </View>
  );
}

export function ChatBubbleIcon() {
  return (
    <View style={{ width: 16, height: 16, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{ position: "absolute", width: 14, height: 11, left: 1, top: 1.5, borderRadius: 4 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{
          position: "absolute",
          width: 4,
          height: 4,
          left: 3.5,
          top: 10,
          transform: "rotate(45deg)",
          borderRadius: 0.5,
        }}
      />
    </View>
  );
}

export function CalendarIcon() {
  return (
    <View style={{ width: 18, height: 18, position: "relative" }}>
      <View
        class="border-[1.5px] border-(--ink-2)"
        style={{
          position: "absolute",
          width: 15,
          height: 13,
          left: 1.5,
          top: 3.5,
          borderRadius: 3,
        }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 15, height: 1.5, left: 1.5, top: 7.5 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 1.6, height: 4, left: 5, top: 1.5, borderRadius: 1 }}
      />
      <View
        class="bg-(--ink-2)"
        style={{ position: "absolute", width: 1.6, height: 4, right: 5, top: 1.5, borderRadius: 1 }}
      />
    </View>
  );
}

export function CheckIcon() {
  return (
    <View style={{ width: 16, height: 16, position: "relative" }}>
      <View
        class="bg-(--green)"
        style={{
          position: "absolute",
          width: 6,
          height: 2,
          left: 2.5,
          top: 9,
          borderRadius: 1,
          transform: "rotate(45deg)",
        }}
      />
      <View
        class="bg-(--green)"
        style={{
          position: "absolute",
          width: 10,
          height: 2,
          left: 5,
          top: 7.5,
          borderRadius: 1,
          transform: "rotate(-45deg)",
        }}
      />
    </View>
  );
}

export function ChevronRightIcon() {
  return (
    <View style={{ width: 14, height: 14, position: "relative" }}>
      <View
        class="border-t-[1.8px] border-r-[1.8px] border-muted-foreground"
        style={{
          position: "absolute",
          width: 7,
          height: 7,
          left: 2.5,
          top: 3.5,
          transform: "rotate(45deg)",
        }}
      />
    </View>
  );
}
