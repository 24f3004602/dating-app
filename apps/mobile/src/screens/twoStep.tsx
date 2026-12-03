/**
 * Two-step sign-in (stage 30c, D181): setting it up, turning it off and new recovery codes (the
 * password again each time), and the code a sign-in asks for once it's on.
 *
 * Setting it up: "Open my authenticator app" hands the key over as an otpauth:// link (Google
 * Authenticator and the like add it); the same key is shown to type in elsewhere. A first code
 * from the app turns it on and shows ten recovery codes, once. Accounts that sign in only with
 * Google are pointed to Google's own 2-Step Verification.
 */
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Linking, StyleSheet, Text, View } from "react-native";

import { ApiError, type Schemas, unwrap } from "@/api/client";
import { messageFor } from "@/api/messages";
import { useAuth } from "@/auth/AuthProvider";
import { BRAND } from "@/config";
import { fill, t } from "@/i18n/en";
import { dateForPeople } from "@/i18n/time";
import { color, radius, space, type } from "@/theme/tokens";
import { FormField } from "@/ui/FormField";
import { Body, Button, Caption, Heading, Loading, Notice, Screen, TextLink, Title } from "@/ui/primitives";
import { type CodeValues, codeSchema, type DeleteAccountValues, deleteAccountSchema, recoveryCodeSchema } from "@/validation/schemas";

const twoStepKey = ["two-step"] as const;

/** "ABCD EFGH IJKL …": a key read off a screen and typed. */
export function groupKey(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}

function useTwoStep() {
  const { api } = useAuth();
  return useQuery({ queryKey: twoStepKey, queryFn: () => unwrap(api.GET("/v1/me/two-step")) });
}

/** Ten codes, each on its own line, selectable to copy. */
function RecoveryCodes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  return (
    <>
      <Heading>{t.twoStep.codesTitle}</Heading>
      <Body>{t.twoStep.codesBody}</Body>
      <View style={styles.codes} accessibilityLabel={t.twoStep.codesTitle}>
        {codes.map((code) => (
          <Text key={code} selectable style={styles.code}>
            {code}
          </Text>
        ))}
      </View>
      <Button label={t.twoStep.codesSaved} onPress={onSaved} />
    </>
  );
}

/** You, then Two-step sign-in. */
export function TwoStepScreen() {
  const { api } = useAuth();
  const queryClient = useQueryClient();
  const status = useTwoStep();
  const [setup, setSetup] = useState<Schemas["SetupOut"] | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [noApp, setNoApp] = useState(false);
  const password = useForm<DeleteAccountValues>({ resolver: zodResolver(deleteAccountSchema), defaultValues: { password: "" } });
  const code = useForm<CodeValues>({ resolver: zodResolver(codeSchema), defaultValues: { code: "" } });

  const refresh = () => queryClient.invalidateQueries({ queryKey: twoStepKey });
  /** The password again, then one of the three changes. */
  const withPassword = (run: (password: string) => Promise<void>) =>
    password.handleSubmit(async (values) => {
      setFailure(null);
      setDone(null);
      try {
        await run(values.password);
        password.reset({ password: "" });
      } catch (err) {
        setFailure(messageFor(err));
      }
    });
  const start = withPassword(async (pw) => {
    setSetup(await unwrap(api.POST("/v1/me/two-step/setup", { body: { password: pw } })));
  });
  const newCodes = withPassword(async (pw) => {
    setCodes((await unwrap(api.POST("/v1/me/two-step/recovery-codes", { body: { password: pw } }))).recovery_codes);
    await refresh();
  });
  const turnOff = withPassword(async (pw) => {
    await unwrap(api.POST("/v1/me/two-step/off", { body: { password: pw } }));
    setDone(t.twoStep.off);
    await refresh();
  });
  const confirm = code.handleSubmit(async (values) => {
    setFailure(null);
    try {
      const out = await unwrap(api.POST("/v1/me/two-step/confirm", { body: { code: values.code.trim() } }));
      setSetup(null);
      setCodes(out.recovery_codes);
      setDone(t.twoStep.othersSignedOut);
      code.reset({ code: "" });
      await refresh();
    } catch (err) {
      setFailure(messageFor(err));
    }
  });
  const openApp = async () => {
    if (!setup) return;
    setNoApp(false);
    try {
      await Linking.openURL(setup.otpauth_uri);
    } catch {
      setNoApp(true); // no app takes otpauth:// links here (or a browser): type the key in
    }
  };

  if (!status.data) {
    return (
      <Screen>
        <Title>{t.twoStep.title}</Title>
        {status.isError ? <Notice kind="error">{messageFor(status.error)}</Notice> : <Loading label={t.common.loading} />}
      </Screen>
    );
  }
  const s = status.data;
  const passwordField = (
    <FormField control={password.control} name="password" label={t.twoStep.password} hint={t.twoStep.passwordHint}
      error={password.formState.errors.password?.message} secureTextEntry autoComplete="current-password" autoCapitalize="none" />
  ); // prettier-ignore
  const messages = (
    <>
      {failure ? <Notice kind="error">{failure}</Notice> : null}
      {done ? <Notice kind="success">{done}</Notice> : null}
    </>
  );

  if (codes) {
    return (
      <Screen>
        <Title>{t.twoStep.title}</Title>
        {messages}
        <RecoveryCodes codes={codes} onSaved={() => setCodes(null)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{t.twoStep.title}</Title>
      <Body>{t.twoStep.intro}</Body>
      {!s.available ? (
        <Notice kind="info">{t.twoStep.googleOnly}</Notice>
      ) : s.on ? (
        <>
          <Notice kind="success">{fill(t.twoStep.onSince, { date: s.on_since ? dateForPeople(s.on_since) : "" })}</Notice>
          <Body>{fill(t.twoStep.codesLeft, { n: s.recovery_codes_left })}</Body>
          {s.recovery_codes_left <= 3 ? <Notice kind="info">{t.twoStep.codesLow}</Notice> : null}
          {passwordField}
          {messages}
          <Button label={t.twoStep.newCodes} hint={t.twoStep.newCodesHint} onPress={newCodes} busy={password.formState.isSubmitting} />
          <Button label={t.twoStep.turnOff} hint={t.twoStep.turnOffHint} variant="secondary" onPress={turnOff} busy={password.formState.isSubmitting} />
          <Caption>{t.twoStep.lost}</Caption>
        </>
      ) : setup ? (
        <>
          <Heading>{fill(t.twoStep.step1, { brand: BRAND })}</Heading>
          <Button label={t.twoStep.openApp} hint={t.twoStep.openAppHint} variant="secondary" onPress={() => void openApp()} />
          {noApp ? <Notice kind="info">{t.twoStep.noApp}</Notice> : null}
          <Body>{t.twoStep.keyLabel}</Body>
          <Text selectable style={styles.key} accessibilityLabel={setup.secret.split("").join(" ")}>
            {groupKey(setup.secret)}
          </Text>
          <Heading>{fill(t.twoStep.step2, { brand: BRAND })}</Heading>
          <FormField control={code.control} name="code" label={t.twoStep.code} error={code.formState.errors.code?.message}
            keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
          {messages}
          <Button label={t.twoStep.turnOn} onPress={confirm} busy={code.formState.isSubmitting} />
        </>
      ) : (
        <>
          {done ? null : passwordField}
          {messages}
          {done ? null : <Button label={t.twoStep.start} onPress={start} busy={password.formState.isSubmitting} />}
        </>
      )}
    </Screen>
  );
}

/** The code a sign-in asks for once two-step sign-in is on: after the password or Google. */
export function SecondStepScreen() {
  const { api, signIn, secondStep, setSecondStep } = useAuth();
  const router = useRouter();
  const [recovery, setRecovery] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const app = useForm<CodeValues>({ resolver: zodResolver(codeSchema), defaultValues: { code: "" } });
  const backup = useForm<CodeValues>({ resolver: zodResolver(recoveryCodeSchema), defaultValues: { code: "" } });
  const form = recovery ? backup : app;

  const submit = form.handleSubmit(async (values) => {
    if (!secondStep) return;
    setFailure(null);
    try {
      const session = await unwrap(api.POST("/v1/auth/second-step", { body: { ticket: secondStep.ticket, code: values.code.trim() } }));
      await signIn(session.token);
      router.replace("/profile");
    } catch (err) {
      if (err instanceof ApiError && err.code === "ticket_invalid") {
        setSecondStep(null);
        setExpired(true);
        return;
      }
      setFailure(messageFor(err));
    }
  });

  if (!secondStep || expired) {
    return (
      <Screen>
        <Title>{t.twoStep.enterTitle}</Title>
        <Notice kind="info">{t.twoStep.expired}</Notice>
        <Button label={t.twoStep.back} onPress={() => router.replace("/sign-in" as Href)} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>{t.twoStep.enterTitle}</Title>
      <Body>{recovery ? t.twoStep.recoveryBody : fill(t.twoStep.enterBody, { brand: BRAND })}</Body>
      {recovery ? (
        <FormField key="recovery" control={backup.control} name="code" label={t.twoStep.recovery} error={backup.formState.errors.code?.message}
          autoCapitalize="none" autoComplete="off" autoCorrect={false} maxLength={32} />
      ) : (
        <FormField key="app" control={app.control} name="code" label={t.twoStep.code} error={app.formState.errors.code?.message}
          keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      )}
      {failure ? <Notice kind="error">{failure}</Notice> : null}
      <Button label={t.twoStep.submit} onPress={submit} busy={form.formState.isSubmitting} />
      <Button
        label={recovery ? t.twoStep.useApp : t.twoStep.useRecovery}
        variant="secondary"
        onPress={() => {
          setFailure(null);
          setRecovery(!recovery);
        }}
      />
      <TextLink label={t.twoStep.back} href={"/sign-in" as Href} />
    </Screen>
  );
}

// The key is base32 (no 0, 1, 8 or 9) and recovery codes leave out 0/o and 1/l/i: the text face reads them.
const styles = StyleSheet.create({
  key: { ...type.label, color: color.text, backgroundColor: color.surface, padding: space.md, borderRadius: radius.md },
  codes: { gap: space.xs, backgroundColor: color.surface, padding: space.md, borderRadius: radius.md },
  code: { ...type.label, color: color.text },
});
