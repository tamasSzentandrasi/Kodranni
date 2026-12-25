import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from 'discord.js';
import { cardAccentColor, type ChatCard, type ChatSelect } from '@kodranni/chat-port';

const STYLE: Record<string, ButtonStyle> = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

export function mapCardToDiscordPayload(card: ChatCard): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[];
} {
  const embed = new EmbedBuilder().setColor(card.color ?? cardAccentColor(card.accent));
  if (card.title) embed.setTitle(card.title);
  if (card.description) embed.setDescription(card.description);
  if (card.thumbnailUrl) embed.setThumbnail(card.thumbnailUrl);
  if (card.imageUrl) embed.setImage(card.imageUrl);
  if (card.fields?.length) {
    embed.addFields(
      card.fields.map((f) => ({
        name: f.name,
        value: f.value.slice(0, 1024),
        inline: f.inline ?? false,
      })),
    );
  }
  if (card.footer) embed.setFooter({ text: card.footer.slice(0, 2048) });

  const embeds = [embed];
  for (const panel of card.panels ?? []) {
    const extra = new EmbedBuilder().setColor(card.color ?? cardAccentColor(card.accent));
    if (panel.title) extra.setTitle(panel.title);
    if (panel.description) extra.setDescription(panel.description);
    if (panel.fields?.length) {
      extra.addFields(
        panel.fields.map((f) => ({
          name: f.name,
          value: f.value.slice(0, 1024),
          inline: f.inline ?? false,
        })),
      );
    }
    if (panel.footer) extra.setFooter({ text: panel.footer.slice(0, 2048) });
    embeds.push(extra);
  }

  const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];

  if (card.buttons?.length) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const b of card.buttons.slice(0, 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(b.id.slice(0, 100))
          .setLabel(b.label.slice(0, 80))
          .setStyle(STYLE[b.style ?? 'secondary'] ?? ButtonStyle.Secondary)
          .setDisabled(Boolean(b.disabled)),
      );
    }
    components.push(row);
  }

  if (card.links?.length) {
    const linkRow = new ActionRowBuilder<ButtonBuilder>();
    for (const l of card.links.slice(0, 5)) {
      linkRow.addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(l.label.slice(0, 80)).setURL(l.url),
      );
    }
    components.push(linkRow);
  }

  if (card.selects?.length) {
    for (const sel of card.selects.slice(0, 4)) {
      components.push(selectToRow(sel));
    }
  }

  return { embeds, components };
}

function selectToRow(sel: ChatSelect): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(sel.id.slice(0, 100))
    .setPlaceholder((sel.placeholder ?? 'Choose…').slice(0, 150))
    .setMinValues(sel.minValues ?? 1)
    .setMaxValues(sel.maxValues ?? 1)
    .addOptions(
      sel.options.slice(0, 25).map((o) => {
        const opt: {
          label: string;
          value: string;
          description?: string;
          default?: boolean;
          emoji?: string;
        } = {
          label: o.label.slice(0, 100),
          value: o.value.slice(0, 100),
        };
        if (o.description) opt.description = o.description.slice(0, 100);
        if (o.default) opt.default = true;
        if (o.emoji) opt.emoji = o.emoji;
        return opt;
      }),
    );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

function jsonRecord(value: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = item;
  return out;
}

/** REST JSON for channel messages / webhook follow-ups (no bot SDK on the Worker). */
export function mapCardToDiscordRest(card: ChatCard): {
  embeds: Record<string, unknown>[];
  components: Record<string, unknown>[];
} {
  const p = mapCardToDiscordPayload(card);
  return {
    embeds: p.embeds.map((e) => jsonRecord(e.toJSON())),
    components: p.components.map((r) => jsonRecord(r.toJSON())),
  };
}
