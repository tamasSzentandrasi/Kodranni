# Traceability matrix

This file is the traceability matrix defined in `docs/standards/testing.md`. It is not an ADR. The sentences are in `doc/arch/notes/N025.md`. An empty test cell has no test yet.

| Requirement identifier | Test procedure identifier | Function identifier |
|---|---|---|
| R001 | | `tideScale` |
| R002 | | `equalOmenBand` |
| R003 | | `omenBandForFooting` |
| R004 | | `isMark` |
| R005 | | `computePoolSize` |
| R006 | | `computePoolSize` |
| R007 | | `executePlayerRoll` |
| R008 | | `executePlayerRoll` |
| R009 | | `refreshCharacterDerived` |
| R010 | | `deskEditCharacter` |
| R011 | | `effectiveFoundation` |
| R012 | | `harmFromOpposed` |
| R013 | | `harmFromUnopposed` |
| R014 | | `armourToRatio` |
| R015 | | `reputationGapToRatio` |
| R016 | | `applyHarm` |
| R017 | | `applyHarm` |
| R018 | `R018 refuses to lower a Harm track at 3 while Dying` | `healHarm`, `deskEditCharacter` |
| R019 | | `deskStabilise` |
| R020 | | `executePlayerRoll` |
| R021 | | `executePlayerRoll` |
| R022 | `R022 deskExertion kills at Exertion 0 while Dying`, `R022 setExertion kills at Exertion 0 while Dying`, `R022 nudgeExertion kills at Exertion 0 while Dying` | `executePlayerRoll`, `deskExertion`, `setExertion`, `nudgeExertion` |
| R023 | | `deskEditCharacter`, `applyHarm` |
| R024 | | `resolveRoll` |
| R025 | | `practiceGain` |
| R026 | | `practiceGain` |
| R027 | | `practiceGain` |
| R028 | | `practiceGain` |
| R029 | `R029 a Marks margin of 0 adds no Practice` | `practiceGain` |
| R030 | | `practiceGain` |
| R031 | | `practiceGain` |
| R032 | | `practiceGain` |
| R033 | `R033 an opposed loss with Exertion spent adds the absolute difference and 2`, `R033 resolveRoll passes the Marks difference` | `practiceGain`, `resolveRoll` |
| R034 | | `basePracticeThreshold` |
| R035 | | `practiceThreshold` |
| R036 | | `absorbPractice` |
| R037 | | `deskSkillStep` |
| R038 | | `deskProposeDegrade` |
| R039 | | `degradePool` |
| R040 | | `degradeCountFromOmen` |
| R041 | | `degradeCountFromOmen` |
| R042 | | `emptyDraft` |
| R043 | | `startCreateFromBot` |
| R044 | | `startCreateFromBot` |
| R045 | | `foundationStepCost` |
| R046 | | `skillStepCost` |
| R047 | | `cumulativeStepCost` |
| R048 | | `birthOmenPoints` |
| R049 | | `guidingHandPoints` |
| R050 | | `exertionMax` |
| R051 | | `echoCapacity` |
| R052 | | `showConfirmCard` |
| R053 | | `restoreRest` |
| R054 | | `deskAddAxis` |
| R055 | | `emptyCommunity` |
| R056 | | `applyWanting` |
| R057 | `R057 every roll includes the Omen die` | `resolveRoll` |
| R058 | `R058 faces 7 and 13 stay Consequences when the scene list names them` | `resolveRoll` |
| R059 | | `completeMemberPlacements` |
| R060 | `R060 R061 stores Foundation 0 and 4 and the Practice bar doubles 0 and halves 4` | `practiceThreshold` |
| R061 | `R060 R061 stores Foundation 0 and 4 and the Practice bar doubles 0 and halves 4` | `spendFoundation` |
| R062 | | `absorbPractice` |
| R063 | | `countFailures` |
| R064 | | `degradePool` |
| R065 | | `reputationGapToRatio` |
| R066 | | `handleCommand` |
| R067 | `R067 refuses a reserved slug and a slug that is already used` | `refusedCampaignSlug` |
| R068 | | `executePlayerRoll` |
| R069 | `R069 loses one die for no Echoes, and one die when a named Echo is over capacity` | `previewPlayerPool` |
| R070 | | `emptyCommunity` |
| R071 | | `deskRemoveAxis` |
| R072 | `R072 refuses to clear Dying without a Healing roll` | `deskStabilise` |
| | `second seed restores a deleted slug and keeps vitality` | `putCharacter`, `seedDemoCampaign` |
| | `replies that an unbound server is not a table` | `campaignForGuild` |
| | `passes a toml guild to the adapter when DISCORD_GUILD_ID is empty` | `startBotRuntime` |
| | `token tunnel url stays pending until metrics ready` | `startCloudflaredTokenTunnel` |
| | `does not record the public URL when the token tunnel exits early` | `openNight` |
| | `records the tunnel pid before the public URL` | `settleMintedTunnel` |
| | `leaves a newer tunnel pid when the origin clear overlaps Go Live` | `settleMintedTunnel` |
| | `kills a tunnel pid that appears while the night is closing` | `closeNight` |
| | `rejects a spawn error when cloudflared has no pid` | `productionNightIo` |
| | `does not load the Fluxer adapter` | `startBotRuntime` |
| | `does not treat a missing cookie as a write` | `deskWriteOn` |
| | `refuses a tunnel, a missing cookie, and a missing Origin` | `rejectDeskWrite` |
| | `stores the minted tunnel and refuses any other https host` | `acceptedSessionOrigin` |
| | `refuses an origin that is not the minted tunnel` | `acceptedSessionOrigin`, `mintedTunnelOrigin` |
| | `does not forward an interaction to an origin that is not the minted tunnel` | `handleDiscordInteraction` |
| | `does not send or list guilds outside the campaign guild` | `handleEdgeRequest` |
| | `refuses to bind a play channel that already names another campaign` | `handleEdgeRequest` |
| | `lets a second campaign claim another channel in the same guild` | `handleEdgeRequest` |
| | `names the other campaign that already uses the Fluxer play channel` | `fluxerPlayChannelTaken` |
