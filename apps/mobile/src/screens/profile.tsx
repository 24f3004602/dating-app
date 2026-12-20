/** My profile, profile editing, photos and privacy. */
import { zodResolver } from "@hookform/resolvers/zod";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";

import {
  absoluteUrl,
  type MyProfile,
  useAreaSearch,
  useDeletePhoto,
  useMe,
  useMyProfile,
  usePhotos,
  usePrompts,
  useReorderPhotos,
  useSavePrivacy,
  useSaveProfile,
  useUploadPhoto,
} from "@/api/hooks";
import { messageFor } from "@/api/messages";
import { useAuth } from "@/auth/AuthProvider";
import { API_URL, WEB_CHECKOUT } from "@/config";
import { fill, t } from "@/i18n/en";
import { PlusRow } from "@/screens/plan";
import { color, radius, space } from "@/theme/tokens";
import { useTour } from "@/tour/TourProvider";
import { FormField } from "@/ui/FormField";
import { MoreButton } from "@/ui/MoreButton";
import {
  Body,
  Button,
  Caption,
  CardTitle,
  ChoiceGroup,
  FieldError,
  Heading,
  ListRow,
  Loading,
  Notice,
  Plate,
  Row,
  Screen,
  Stack,
  SuggestionChips,
  SwitchRow,
  TextField,
  Thumb,
  Title,
} from "@/ui/primitives";
import { Sheet } from "@/ui/Sheet";
import { VerifiedTick } from "@/ui/VerifiedTick";
import { GENDERS, IDENTITIES, INTENTS, type ProfileValues, profileSchema } from "@/validation/schemas";

const genderOptions = GENDERS.map((g) => ({ value: g, label: t.gender[g] }));
const identityOptions = IDENTITIES.map((i) => ({ value: i, label: t.identity[i] }));
const intentOptions = INTENTS.map((i) => ({ value: i, label: t.intent[i] }));

/**
 * The cities offered before anyone types (D187; the owner: "keep only 10 most famous cities"): India's
 * ten largest by population, in alphabetical order. Each is a search for itself, so Delhi lists its
 * own areas; any other town is typed. apps/api/tests/test_profiles.py checks each one finds its city.
 */
export const POPULAR_CITIES = ["Ahmedabad", "Bengaluru", "Chennai", "Delhi", "Hyderabad", "Jaipur", "Kolkata", "Mumbai", "Pune", "Surat"] as const;

function QueryError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <Notice kind="error">{messageFor(error)}</Notice>
      <Button label={t.common.retry} variant="secondary" onPress={retry} />
    </>
  );
}

/** Photos are kept to six (the API's limit too). */
const MAX_PHOTOS = 6;

/** `canPay`: whether the plan can be bought in this build (config.ts), for its row (D199). */
export function ProfileScreen({ canPay = WEB_CHECKOUT }: { canPay?: boolean } = {}) {
  const router = useRouter();
  const { signOut, signOutEverywhere } = useAuth();
  const profile = useMyProfile();
  const me = useMe();
  const tour = useTour();

  if (profile.isPending) return <Loading label={t.common.loading} />;
  if (profile.isError) {
    return (
      <Screen>
        <QueryError error={profile.error} retry={() => void profile.refetch()} />
      </Screen>
    );
  }
  const p = profile.data;
  // The app tour (D136), any time: with the places when there's a profile, on its own before.
  const tourRow = tour ? <ListRow label={t.tour.replay} hint={t.tour.replayHint} onPress={tour.replay} /> : null;
  const labels = me.data
    ? [
        t.profile.ageDeclared,
        me.data.verification.email === "verified" ? t.profile.emailVerified : null,
        p?.photo_verified ? t.tick.label : null, // a selfie our team checked (D164): still not an ID check
        t.profile.identityNotChecked,
      ]
    : [];

  return (
    <Screen>
      <Title>{t.profile.title}</Title>
      {p === null ? (
        <>
          <Heading>{t.profile.emptyTitle}</Heading>
          <Body>{t.profile.emptyBody}</Body>
          <Button label={t.profile.create} onPress={() => router.push("/profile/edit")} />
        </>
      ) : (
        <ProfileSummary profile={p} />
      )}
      {labels.length ? <Body muted>{labels.filter(Boolean).join(" · ")}</Body> : null}
      {/* The places under You, as stops down a list (D108); Today, Likes and Matches are on the bottom bar (D105). */}
      {p ? (
        <View style={styles.list}>
          <ListRow label={t.profile.edit} opens onPress={() => router.push("/profile/edit")} />
          <ListRow
            label={t.profile.photos}
            hint={fill(t.profile.photoCount, { n: p.photos.length, max: MAX_PHOTOS })}
            opens
            onPress={() => router.push("/photos")}
          />
          <ListRow
            label={t.photoCheck.open}
            hint={p.photo_verified ? t.photoCheck.openVerified : t.photoCheck.openHint}
            opens
            onPress={() => router.push("/photo-check")}
          />
          <ListRow label={t.preferences.open} opens onPress={() => router.push("/preferences")} />
          <PlusRow canPay={canPay} />
          <ListRow label={t.profile.privacy} hint={privacyHint(p)} opens onPress={() => router.push("/privacy")} />
          <ListRow label={t.safety.open} opens onPress={() => router.push("/safety")} />
          <ListRow label={t.notifications.open} opens onPress={() => router.push("/notifications")} />
          {tourRow}
        </View>
      ) : tourRow ? (
        <View style={styles.list}>{tourRow}</View>
      ) : null}
      {/* The account comes last and quiet: signing out ends sessions, not data; deleting asks on its own screen. */}
      <View style={styles.account}>
        <ListRow label={t.profile.signOut} onPress={() => void signOut()} />
        <ListRow label={t.profile.signOutAll} hint={t.profile.signOutAllHint} onPress={() => void signOutEverywhere()} />
        <ListRow label={t.twoStep.open} hint={t.twoStep.openHint} opens onPress={() => router.push("/two-step")} />
        <ListRow label={t.profile.deleteAccount} opens onPress={() => router.push("/delete-account")} />
      </View>
    </Screen>
  );
}

/** The Privacy row says what's chosen, in the Privacy screen's own words; paused comes first. */
function privacyHint(p: MyProfile): string {
  if (p.discovery_paused) return t.profile.paused;
  return p.visibility === "everyone" ? t.privacy.everyone : t.privacy.likedOnly;
}

function ProfileSummary({ profile }: { profile: MyProfile }) {
  const cover = profile.photos[0];
  return (
    <View style={styles.summary}>
      {/* As you appear on Today: the 4:5 cover and your name on its plate (D105, D108). */}
      <View style={styles.card}>
        {cover ? <Thumb portrait uri={absoluteUrl(API_URL, cover.urls.small)} label={t.photos.coverAlt} /> : null}
        <Stack>
          <Plate heading level={2}>{`${profile.display_name}, ${profile.age}`}</Plate>
          {profile.photo_verified ? <VerifiedTick /> : null}
          <Body>{t.intent[profile.intent]}</Body>
          {profile.identities.length > 0 ? <Body>{profile.identities.map((i) => t.identity[i]).join(" · ")}</Body> : null}
          <Body muted>{`${profile.area.name}, ${profile.area.city}`}</Body>
        </Stack>
      </View>
      {profile.readiness.ready ? (
        <Notice kind="success">{t.profile.ready}</Notice>
      ) : (
        <Notice kind="info">{`${t.profile.notReady}. ${fill(t.profile.needPhotos, { n: profile.readiness.approved_photos_needed })}`}</Notice>
      )}
    </View>
  );
}

function toFormValues(p: MyProfile | null | undefined): ProfileValues {
  return {
    displayName: p?.display_name ?? "",
    gender: p?.gender ?? (undefined as unknown as ProfileValues["gender"]),
    interestedIn: p?.interested_in ?? [],
    identities: p?.identities ?? [],
    intent: p?.intent ?? (undefined as unknown as ProfileValues["intent"]),
    bio: p?.bio ?? "",
    areaId: p?.area.id ?? "",
    prompts: p?.prompts.map((x) => ({ key: x.key, answer: x.answer })) ?? [],
  };
}

export function EditProfileScreen() {
  const router = useRouter();
  const profile = useMyProfile();
  const prompts = usePrompts();
  const save = useSaveProfile();
  const [failure, setFailure] = useState<string | null>(null);
  const [areaQuery, setAreaQuery] = useState("");
  // A popular city's chip writes it into the search; the chips stay until the member types, so the
  // one pressed keeps the focus (D187).
  const [cityPressed, setCityPressed] = useState(false);
  const [picked, setPicked] = useState<{ id: string; city: string; name: string } | null>(null);
  const areaNeedle = areaQuery.trim();
  const searching = areaNeedle.length >= 2;
  const found = useAreaSearch(searching ? areaNeedle : "");
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: toFormValues(null) });
  const promptFields = useFieldArray({ control: form.control, name: "prompts" });
  const { reset } = form;

  useEffect(() => {
    if (profile.data !== undefined) reset(toFormValues(profile.data));
  }, [profile.data, reset]);

  if (profile.isPending || prompts.isPending) return <Loading label={t.common.loading} />;
  const failed = profile.error ?? prompts.error;
  if (failed) {
    return (
      <Screen>
        <QueryError error={failed} retry={() => void Promise.all([profile.refetch(), prompts.refetch()])} />
      </Screen>
    );
  }

  const e = form.formState.errors;
  const chosenKeys = form.watch("prompts").map((p) => p.key);
  const unused = (prompts.data ?? []).filter((p) => !chosenKeys.includes(p.key));
  const promptText = new Map((prompts.data ?? []).map((p) => [p.key, p.text]));
  // Across India (D162): the server's matches once two letters are typed. Before that, ten popular
  // cities to search with a tap (D187), not the server's featured list of 83 areas.
  const shownAreas = searching ? (found.data ?? []) : [];
  // The chosen area stays in view whatever the list shows (impeccable's finish review, D116).
  const areaId = form.watch("areaId");
  const chosenArea = [picked, ...shownAreas, profile.data?.area].find((a) => a?.id === areaId);

  const submit = form.handleSubmit(async (v) => {
    setFailure(null);
    try {
      await save.mutateAsync({
        display_name: v.displayName,
        gender: v.gender,
        interested_in: v.interestedIn,
        identities: v.identities,
        intent: v.intent,
        bio: v.bio.trim() ? v.bio : null,
        area_id: v.areaId,
        prompts: v.prompts.map((p) => ({ key: p.key, answer: p.answer })),
      });
      router.back();
    } catch (err) {
      setFailure(messageFor(err));
    }
  });

  return (
    <Screen>
      <Title>{profile.data ? t.profile.edit : t.profile.create}</Title>
      <FormField control={form.control} name="displayName" label={t.editProfile.name} hint={t.editProfile.nameHint}
        error={e.displayName?.message} autoComplete="given-name" />
      <Controller control={form.control} name="gender" render={({ field }) => (
        <ChoiceGroup label={t.editProfile.gender} options={genderOptions} value={field.value} onChange={field.onChange} error={e.gender?.message} />
      )} />
      <Controller control={form.control} name="interestedIn" render={({ field }) => (
        <ChoiceGroup multiple label={t.editProfile.interestedIn} options={genderOptions} value={field.value} onChange={field.onChange} error={e.interestedIn?.message} />
      )} />
      <Controller control={form.control} name="identities" render={({ field }) => (
        <ChoiceGroup multiple label={t.editProfile.identities} options={identityOptions} value={field.value} onChange={field.onChange} error={e.identities?.message} />
      )} />
      <Caption>{t.editProfile.identitiesHint}</Caption>
      <Controller control={form.control} name="intent" render={({ field }) => (
        <ChoiceGroup layout="list" label={t.editProfile.intent} options={intentOptions} value={field.value} onChange={field.onChange} error={e.intent?.message} />
      )} />
      <FormField control={form.control} name="bio" label={t.editProfile.bio} hint={t.editProfile.bioHint} error={e.bio?.message}
        multiline numberOfLines={4} maxLength={500} />
      {/* The chosen area heads its own section, close to the search, not under About me (the review's verdict pass). */}
      <View style={styles.areaGroup}>
        {chosenArea ? <Body>{fill(t.editProfile.areaChosen, { area: `${chosenArea.name}, ${chosenArea.city}` })}</Body> : null}
        <TextField label={t.editProfile.areaSearch} hint={`${t.editProfile.areaSearchHint} ${t.editProfile.areaHint}`} value={areaQuery}
          onChangeText={(text) => {
            setAreaQuery(text);
            setCityPressed(false);
          }}
          autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
      </View>
      {!searching || cityPressed ? (
        <SuggestionChips label={t.editProfile.areaPopular} hint={t.editProfile.areaPopularHint} items={POPULAR_CITIES}
          onPress={(city) => {
            setAreaQuery(city);
            setCityPressed(true);
          }} />
      ) : null}
      <Controller control={form.control} name="areaId" render={({ field }) => searching ? (
        <ChoiceGroup label={t.editProfile.area} value={field.value} error={e.areaId?.message}
          onChange={(id) => {
            field.onChange(id);
            setPicked(shownAreas.find((a) => a.id === id) ?? null);
          }}
          options={shownAreas.map((a) => ({ value: a.id, label: `${a.name}, ${a.city}` }))} />
      ) : (
        <FieldError message={e.areaId?.message} />
      )} />
      {searching && found.isSuccess && !found.isPlaceholderData && shownAreas.length === 0 ? (
        <Body muted>{t.editProfile.areaNone}</Body>
      ) : null}
      {searching && found.isError ? <Notice kind="error">{messageFor(found.error)}</Notice> : null}
      <Caption>{t.editProfile.areaSource}</Caption>
      <Heading>{t.editProfile.prompts}</Heading>
      {promptFields.fields.map((f, index) => (
        <View key={f.id} style={styles.prompt}>
          <Body>{promptText.get(form.watch(`prompts.${index}.key`)) ?? ""}</Body>
          <FormField control={form.control} name={`prompts.${index}.answer`} label={t.editProfile.answer}
            error={e.prompts?.[index]?.answer?.message} multiline maxLength={200} />
          <Button label={t.editProfile.removePrompt} variant="secondary" onPress={() => promptFields.remove(index)} />
        </View>
      ))}
      {promptFields.fields.length < 3 ? (
        <ChoiceGroup layout="list" label={t.editProfile.addPrompt} value={undefined} onChange={(key) => promptFields.append({ key, answer: "" })}
          options={unused.map((p) => ({ value: p.key, label: p.text }))} />
      ) : null}
      {failure ? <Notice kind="error">{failure}</Notice> : null}
      <Button label={t.common.save} onPress={submit} busy={form.formState.isSubmitting} />
    </Screen>
  );
}

export function PhotosScreen() {
  const photos = usePhotos();
  const upload = useUploadPhoto();
  const remove = useDeletePhoto();
  const reorder = useReorderPhotos();
  const [failure, setFailure] = useState<string | null>(null);
  const [menu, setMenu] = useState<number | null>(null); // the photo whose options are open

  if (photos.isPending) return <Loading label={t.common.loading} />;
  if (photos.isError) {
    return (
      <Screen>
        <QueryError error={photos.error} retry={() => void photos.refetch()} />
      </Screen>
    );
  }
  const list = photos.data;

  const add = async () => {
    setFailure(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFailure(t.photos.permission);
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    const asset = picked.canceled ? undefined : picked.assets[0];
    if (!asset) return;
    upload.mutate(
      // Shrunk on the device before it's sent (D189); the size helps a very wide photo keep enough height.
      { uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName, width: asset.width, height: asset.height },
      { onError: (err) => setFailure(messageFor(err)) },
    );
  };

  const move = (index: number, by: -1 | 1) => {
    const ids = list.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + by, 0, moved);
    reorder.mutate(ids, { onError: (err) => setFailure(messageFor(err)) });
  };

  const open = menu === null ? undefined : list[menu];
  const nth = (index: number) => ({ n: index + 1, total: list.length });

  return (
    <Screen>
      <Title>{t.photos.title}</Title>
      {list.length === 0 ? <Body>{t.photos.empty}</Body> : null}
      {/* Each photo as it's kept (4:5), its review state, and its options behind More (D109). */}
      {list.map((photo, index) => (
        <View key={photo.id} style={styles.photoRow}>
          <Thumb portrait uri={absoluteUrl(API_URL, photo.urls.small)} label={fill(t.photos.alt, nth(index))} />
          <Stack>
            <CardTitle>{t.photos[photo.moderation_state]}</CardTitle>
            {index === 0 ? <Body muted>{t.photos.first}</Body> : null}
          </Stack>
          <MoreButton tone="sign" label={fill(t.photos.options, nth(index))} onPress={() => setMenu(index)} />
        </View>
      ))}
      {failure ? <Notice kind="error">{failure}</Notice> : null}
      {list.length < MAX_PHOTOS ? (
        <Button label={t.photos.add} onPress={() => void add()} busy={upload.isPending} />
      ) : (
        <Body muted>{t.photos.limit}</Body>
      )}
      <PhotoMenu
        open={open !== undefined}
        name={menu === null ? "" : fill(t.photos.alt, nth(menu))}
        label={menu === null ? "" : fill(t.photos.options, nth(menu))}
        canMoveEarlier={menu !== null && menu > 0}
        canMoveLater={menu !== null && menu < list.length - 1}
        busy={remove.isPending}
        onClose={() => setMenu(null)}
        onMove={(by) => {
          if (menu === null) return;
          setMenu(null);
          move(menu, by);
        }}
        onDelete={() => {
          if (!open) return;
          remove.mutate(open.id, {
            onSettled: (_data, err) => {
              setMenu(null);
              if (err) setFailure(messageFor(err));
            },
          });
        }}
      />
    </Screen>
  );
}

type PhotoMenuProps = {
  open: boolean;
  name: string;
  label: string;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  busy: boolean;
  onClose: () => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
};

/** A photo's options in a sheet headed by which photo it is: move it, or delete it (asked first; Cancel closes). */
function PhotoMenu({ open, name, label, canMoveEarlier, canMoveLater, busy, onClose, onMove, onDelete }: PhotoMenuProps) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!open) setConfirming(false);
  }, [open]);
  return (
    <Sheet visible={open} onClose={onClose} label={label}>
      <Plate>{name}</Plate>
      {confirming ? (
        <View style={styles.question}>
          <Notice kind="info">{t.photos.confirmDelete}</Notice>
          <Row>
            <View style={styles.grow}>
              <Button label={t.photos.remove} variant="danger" busy={busy} onPress={onDelete} />
            </View>
            <View style={styles.grow}>
              <Button label={t.common.cancel} variant="secondary" onPress={onClose} />
            </View>
          </Row>
        </View>
      ) : (
        <>
          <View>
            {canMoveEarlier ? <ListRow label={t.photos.moveUp} onPress={() => onMove(-1)} /> : null}
            {canMoveLater ? <ListRow label={t.photos.moveDown} onPress={() => onMove(1)} /> : null}
            <ListRow label={t.photos.remove} tone="danger" onPress={() => setConfirming(true)} />
          </View>
          <Button label={t.common.close} variant="secondary" onPress={onClose} />
        </>
      )}
    </Sheet>
  );
}

export function PrivacyScreen() {
  const router = useRouter();
  const profile = useMyProfile();
  const save = useSavePrivacy();
  const [failure, setFailure] = useState<string | null>(null);

  if (profile.isPending) return <Loading label={t.common.loading} />;
  if (profile.isError || !profile.data) {
    return (
      <Screen>
        <QueryError error={profile.error} retry={() => void profile.refetch()} />
      </Screen>
    );
  }
  const p = profile.data;
  const update = (body: { visibility?: "everyone" | "liked_only"; discovery_paused?: boolean }) =>
    save.mutate(body, { onError: (err) => setFailure(messageFor(err)) });

  return (
    <Screen>
      <Title>{t.privacy.title}</Title>
      <ChoiceGroup layout="list" label={t.privacy.visibility} value={p.visibility} onChange={(v) => update({ visibility: v })}
        options={[{ value: "everyone", label: t.privacy.everyone }, { value: "liked_only", label: t.privacy.likedOnly }]} />
      <Body muted>{t.privacy.likedOnlyHint}</Body>
      <SwitchRow label={t.privacy.pause} value={p.discovery_paused} onChange={(v) => update({ discovery_paused: v })} />
      <Body muted>{t.privacy.pauseHint}</Body>
      {failure ? <Notice kind="error">{failure}</Notice> : null}
      <Heading>{t.privacy.deleteHeading}</Heading>
      <Body muted>{t.privacy.deleteSummary}</Body>
      <Button label={t.privacy.deleteOpen} variant="secondary" onPress={() => router.push("/delete-account")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: space.md },
  areaGroup: { gap: space.xs },
  card: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  // The rows draw a line under each; a list closes its top with one too.
  list: { borderTopWidth: 1, borderTopColor: color.border },
  // The account rows start after a gap, not a second line (seen on the phone as an empty row).
  account: { marginTop: space.lg },
  // Square, as the person screen shows prompts (the Interchange, D105).
  prompt: { gap: space.sm, padding: space.md, borderRadius: radius.plate, backgroundColor: color.surface },
  photoRow: { flexDirection: "row", gap: space.md, alignItems: "center" },
  question: { gap: space.md },
  grow: { flex: 1 },
});
