require("dotenv").config();
const { Client, GatewayIntentBits, Partials, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType } = require("discord.js");

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ],
    partials: [Partials.Channel]
});

let queue = [];
let queueMessage = null;

client.once("ready", async () => {
    console.log(`Logged in as ${client.user.tag}`);

    const guild = client.guilds.cache.get(process.env.GUILD_ID);
    if (!guild) return console.log("Guild not found.");

    const queueChannel = guild.channels.cache.find(c => c.name === process.env.QUEUE_CHANNEL);
    if (!queueChannel) return console.log("Queue channel not found.");

    // Create queue message with buttons
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("join").setLabel("Join Queue").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("leave").setLabel("Leave Queue").setStyle(ButtonStyle.Danger)
    );

    queueMessage = await queueChannel.send({
        content: "**Ranked Queue**\nClick a button to join or leave.\n\nCurrent Queue:\n*(empty)*",
        components: [row]
    });
});

client.on("interactionCreate", async interaction => {
    if (!interaction.isButton()) return;

    const user = interaction.user;

    if (interaction.customId === "join") {
        if (!queue.includes(user.id)) queue.push(user.id);
    }

    if (interaction.customId === "leave") {
        queue = queue.filter(id => id !== user.id);
    }

    await updateQueueMessage(interaction);

    if (queue.length === 8) {
        await startMatch(interaction.guild);
    }
});

async function updateQueueMessage(interaction) {
    const names = queue.map(id => `<@${id}>`).join("\n") || "*(empty)*";

    await queueMessage.edit({
        content: `**Ranked Queue**\nClick a button to join or leave.\n\nCurrent Queue:\n${names}`,
        components: queueMessage.components
    });

    await interaction.deferUpdate();
}

async function startMatch(guild) {
    const category = guild.channels.cache.find(c => c.name === process.env.CATEGORY_NAME && c.type === ChannelType.GuildCategory);

    if (!category) return console.log("Category not found.");

    // Shuffle queue
    const shuffled = queue.sort(() => Math.random() - 0.5);

    const team1 = shuffled.slice(0, 4);
    const team2 = shuffled.slice(4, 8);

    // Create voice channels
    const team1VC = await guild.channels.create({
        name: "Team 1",
        type: ChannelType.GuildVoice,
        parent: category.id
    });

    const team2VC = await guild.channels.create({
        name: "Team 2",
        type: ChannelType.GuildVoice,
        parent: category.id
    });

    // Move players
    for (const id of team1) {
        const member = guild.members.cache.get(id);
        if (member?.voice?.channel) {
            await member.voice.setChannel(team1VC);
        }
    }

    for (const id of team2) {
        const member = guild.members.cache.get(id);
        if (member?.voice?.channel) {
            await member.voice.setChannel(team2VC);
        }
    }

    // Announce teams
    const queueChannel = guild.channels.cache.find(c => c.name === process.env.QUEUE_CHANNEL);
    queueChannel.send(
        `**Match Ready!**\n\n**Team 1:**\n${team1.map(id => `<@${id}>`).join("\n")}\n\n**Team 2:**\n${team2.map(id => `<@${id}>`).join("\n")}`
    );

    // Reset queue
    queue = [];
    await updateQueueMessage({ deferUpdate: async () => {} });

    // Auto-delete channels when empty
    monitorVoiceChannels(team1VC, team2VC);
}

function monitorVoiceChannels(vc1, vc2) {
    const interval = setInterval(async () => {
        if (vc1.members.size === 0 && vc2.members.size === 0) {
            await vc1.delete().catch(() => {});
            await vc2.delete().catch(() => {});
            clearInterval(interval);
        }
    }, 5000);
}

client.login(process.env.TOKEN);
