use std::path::Path;

use sqlx::migrate::{Migration, MigrationType};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{Connection, SqlStr, Sqlite, SqliteConnection, Transaction};

pub(crate) const NPC_STATE_VERSION: i64 = 100_036;
pub(crate) const CARD_GAME_VERSION: i64 = 100_037;

struct ForkMigration {
    old_version: i64,
    version: i64,
    checksum: &'static str,
}

// SHA-384 of the SQL in the old fork releases. The same SQL now has reserved versions.
const FORK_MIGRATIONS: [ForkMigration; 2] = [
    ForkMigration {
        old_version: 36,
        version: NPC_STATE_VERSION,
        checksum: "1e7d1ea839610a03196dff2523415f5c3fbee5d888944fefffd8566f26791d05d266922eed94b8c5f11366129bf1cd73",
    },
    ForkMigration {
        old_version: 37,
        version: CARD_GAME_VERSION,
        checksum: "04c046e7d2415bd808368c99d395b6f73ae184d9586f9c158133ef7ca4b6266f11f9bcd9c079f706bbeca8f85a3bf881",
    },
];

pub(crate) async fn prepare_existing_database(db_path: &Path) -> Result<(), sqlx::Error> {
    let options = SqliteConnectOptions::new().filename(db_path);
    let mut connection = SqliteConnection::connect_with(&options).await?;
    prepare_migration_history(&mut connection).await
}

async fn prepare_migration_history(connection: &mut SqliteConnection) -> Result<(), sqlx::Error> {
    let mut tx = connection.begin_with("BEGIN IMMEDIATE").await?;
    let has_history: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = '_sqlx_migrations')",
    )
    .fetch_one(&mut *tx)
    .await?;
    if has_history {
        apply_checksum_patch(&mut tx).await?;
        renumber_fork_migrations(&mut tx).await?;
    }
    tx.commit().await
}

fn sqlx_migration(version: i64, description: &'static str, sql: &'static str) -> Migration {
    Migration::new(
        version,
        description.into(),
        MigrationType::ReversibleUp,
        SqlStr::from_static(sql),
        false,
    )
}

async fn renumber_fork_migrations(tx: &mut Transaction<'_, Sqlite>) -> Result<(), sqlx::Error> {
    let history: Vec<(i64, bool, Vec<u8>)> =
        sqlx::query_as("SELECT version, success, checksum FROM _sqlx_migrations ORDER BY version")
            .fetch_all(&mut **tx)
            .await?;

    let migrations = crate::migrations();
    let checksum_for = |version| {
        migrations
            .iter()
            .find(|migration| migration.version == version)
            .map(|migration| {
                sqlx_migration(version, migration.description, migration.sql)
                    .checksum
                    .into_owned()
            })
    };

    let mut has_legacy_fork = false;
    for (version, _, checksum) in &history {
        let Some(fork) = FORK_MIGRATIONS
            .iter()
            .find(|fork| fork.old_version == *version)
        else {
            continue;
        };
        if hex::encode(checksum) == fork.checksum {
            has_legacy_fork = true;
        } else if checksum_for(*version).as_ref() != Some(checksum) {
            return Err(sqlx::Error::Protocol(format!(
                "Unrecognized database migration checksum at version {version}"
            )));
        }
    }
    if !has_legacy_fork {
        return Ok(());
    }

    // Validate the entire legacy prefix before making changes. A restart after a
    // previous renumbering has no old fork checksums and takes the return above.
    let is_legacy_fork = matches!(history.len(), 36 | 37)
        && history
            .iter()
            .zip(1..)
            .all(|((version, success, checksum), expected)| {
                let current_version = FORK_MIGRATIONS
                    .iter()
                    .find(|fork| fork.old_version == *version)
                    .map_or(*version, |fork| fork.version);
                *version == expected
                    && *success
                    && checksum_for(current_version).as_ref() == Some(checksum)
            });
    if !is_legacy_fork {
        return Err(sqlx::Error::Protocol(
            "Database has a mixed or incomplete fork migration history".to_owned(),
        ));
    }

    for fork in FORK_MIGRATIONS.iter().take(history.len() - 35) {
        sqlx::query("UPDATE _sqlx_migrations SET version = ? WHERE version = ?")
            .bind(fork.version)
            .bind(fork.old_version)
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}

async fn apply_checksum_patch(tx: &mut Transaction<'_, Sqlite>) -> Result<(), sqlx::Error> {
    // Tuple structure
    // * 1st field - Migration version
    // * 2nd field - Bad CRLF Checksum
    // * 3rd field - Good LF Checksum
    let fixups: &[(i64, &str, &str)] = &[
        (
            1,
            "80961C08C9AB9078DE7962994CB834182FE654B8A556CC4007616AC84761F9A672169CF53B74E67B49BBFA0A03DBF992",
            "45DA77529E456E527B54A698A60CEB116918F72B753A751B2646929268787C56EC0552EBCE30B8501D11210A56413EEE",
        ),
        (
            2,
            "1E5590E528E0633027A04887DAB71B7A94B8CCDE46396318FA8BC5CF50E91EF9EF50829D9625DB5C18A9A4E783B9C724",
            "D5FC3CF234782E9FB48C4E294848301588E0A180217EECD74314353C01F88383A3A0DCD3583E0BA19C79F11C190BBE5F",
        ),
        (
            3,
            "506D827203B42F9A3D899E8442C8FD37F9CADC740F1BA86F8AB1188397DF7E9165E4B31DE8670E81242E42967B4D5F4C",
            "3216C4EFC2E016C2A8952B78F472BE07029537C077CE8967AD8AEADCB11FF57ECD47EF192C9D5CAE6F7F110F245D78C5",
        ),
        (
            4,
            "F3783F2D6F73289783A660AAFDADD62FBEC7AF1710124376E5669978309824EF4641AF20F0C75F50C1F3F59B51779A8F",
            "FBE05AE8F7E494EFD817CFD6C8557CB2E65F13A8471814765B287234B719A3CC05358C82BCEEB8341BA77BCDA5D88F7E",
        ),
        (
            5,
            "67918F657AC44D833256697B2CB1B48789CA997C84FAA07C3682BB3722D4CE8434B7857F53C84BA18D9258FB1FDFF9F8",
            "25BE4F4C3C52CF996A2CA68B8C9D103A49922D7CACA45BC886895C3293DB3370837A54AB45DD59D0B2C840150417A9AC",
        ),
        (
            6,
            "56DB36F22D11426A18725763292B9968438D5CF978D518EE70D057ED7FDA6173F3191AA3847E9A0D5BF6793D69933345",
            "66901605CF15AAF8C393B5BA399341F35799C4130C234D7F82C0FC5EEE25F2FF0C1BD6124E16BDBD7DACD566DAB3E838",
        ),
        (
            7,
            "E4033780CD513A8F812E5D8E115D49E7C3535D51907AE1E2F1B8D10864FFA2176EA475F417CC93E8382D7DFC7B9A45F8",
            "CA02DF9CC1C9DE198162278148B0D5606151D1567FF778FF4C709F420100EE94FA2F753DDC0DB5B4B0147C64E3F06F5E",
        ),
        (
            8,
            "68606B555B1418C60C68DFEF64F1B523721528241636948E11EE98A58E1F72531F6A182D5BF2C2EE1B7B69922F019E74",
            "7914E875C0C87FA5B695A940CA64A4CCE9E26989ADD2F6D6AA724434D48E8AB88FDC111448E4C9D6BF96EB13A04A13A0",
        ),
        (
            9,
            "67C62F366C4C4D6A2A39879FE865B72FB806C111FD887E6DC977A537C5B5C8A1F31F8237CA1EFB2E41B063E4E0DFE953",
            "D474DF1322AA9FC5ADBF8011F8F5972DF969E5E2F1C2DDE617390BB2ECD506D927B8D5A4D246E6AC01C9DD294D3F59DA",
        ),
        (
            10,
            "B7D81C8D0F477C99B06D6ECB190CFE579E3E5D28E0006F1AB91D8ACB6A625DFD3509BDD8286A7382C219CD7175D89EE8",
            "EE1C4B7D3AA69D108F604E79C6B7FB739111F76BFB5508D84EAFEED19A00427756CDAB6B0E9D44122BB6707E77FF4448",
        ),
        (
            11,
            "9ECBC1666EC858C1C57A393B968FF1AF7EDC0AC31B9ADAB452592F14A2BF8E82E47773C1B046F4464553A01609EBE6B9",
            "57A1FA86177C63D3C166B49EAB859AF2ED537D16D860B420055AE82969FC7A7AA6BE4B4D1F63E37F5FAAF432B97733B3",
        ),
        (
            12,
            "5A96C0FAFBA9C232F56524B92F77C9781D0F7A188DD29355FBFDBBB6FCE99B4A3744BF6D5016DC59C693ED43C0F0B605",
            "800194075E7E977E865B34D9C0B24225429A810582A4E0BD5A991C3B18C208ACC9EA1F9B23A6557C019CA8471AF78538",
        ),
        (
            13,
            "2EFFFB25AC647EBA3639B76E295F4BAC0C131E4320434C233C046C7303A10C1BA0588B58CAC2ADF521ED22114FA33D94",
            "78CC8D573EC459D9C1F4ECCCC8C570BB1F5A2EB70B6E53C8792B3B4ED05C9E49FD400DDFE229C0F76AC886BE4EBF625B",
        ),
        (
            14,
            "E702F3FED6D91843C0F9D783389F3DE6E71763795D23E9D78195D7C05188E4630CC2DBE4F009A8ABCDE11B5BDE52CE45",
            "C0E40E74674C907D0408B1ED2B6807451C308FCBA2342C3AC8BC74DBADD1D8C855B0E8129871EE69DAF69FCB622E2C50",
        ),
        (
            15,
            "3ADCE4ACFABC707AACA1CCB7715AF977B9AC6AF88E4D14EC7A83E3DD50083189F7B1F2363815F50221F9CC2CAFD78C58",
            "C4FA27EA2A5EDFFC5C6409DAE12D17929B7D138D983F0186AC73A978810FE07909F814351A2B1E4BC356D14E2F833E6F",
        ),
        (
            16,
            "6C5BB0966CEEE341971B618C6CD773AC5074B2FD5FD2EE4B9050000319BF63EAE75569D724AC470EEE2DF9EEE93FFCFE",
            "A1D4EE745DD7579C64405319765250CE4F240CDB7844570FEB833EFD1EE9167E5812DEB06751B176DF8F3FEE1623B4AC",
        ),
        (
            17,
            "5AC750445870E7A521EAC7C923797F7F63F7276FFAD8D82C2A1706E01D5830B54DB2DF09B91D80487DFC4CD3AFA8D443",
            "F3FE334A6E8C1EE2BFEC76EA7EE6864F9B3955D6FFE2457C1C3C7779D1C1EC3623FDA7793E5A909DFE5E17F23EDD85B2",
        ),
        (
            18,
            "E02046D1CB78683B584A1A2C1DE0545E2630D41EDCE50F63F733A29494CD24573AB4F4773538A4EFCFA0B875DBF24B1C",
            "C159B2590C93055B83D4277EEBC30D842BC6204189CACA54E289F65154B28E7D1215F9290D4D0CC490BDC64D7D44D926",
        ),
        (
            19,
            "1780E807250AD7465D349D1A1217897616D529F734BC620A71109B70E9148B57614C6223DDC282DFDD4DCA43AFCD02D5",
            "000B050F0EE6F0968682BDC52C6E2C1A1A48D9AC65806D9D4203088C74AFC3DA8853B77D4FE006D33358F6AACDDB7296",
        ),
        (
            20,
            "3A4D6765C2C95C262231BA2C49581481DABCAAAA1471FBDCFE5469AB87EFB9522CA3B9D21E1BF21B496C006F1063E6DB",
            "08347C1ACB35B2C40A64620F697EA5C6DAC31743B0C7918655EAF816CAFA905F07FAC7833BDBCE9594F937B39A7765D2",
        ),
        (
            21,
            "9AD364A98418C4CF042C80D5C22CE9E20550A409E7FC895084EFBC26D8060904BFEEF2FE9BF2DD9A1DCE2383BACABF3A",
            "EE146CE53919F3556BA55E90FF05A8226AF4CB177FF1F3AD97C4B7C2212DCFF4AEFC2B8E90BB96D51084B1D4AD34EC91",
        ),
        (
            22,
            "DEFB01539A9F501750F34D0C095696A3E3DE920558A5EF392B28CCF6192BDFCA3BFFA0AE73AAEEB9A31849711602DA62",
            "CA7858368F9A9302C497D114C466D5524D5C8B05275CE38E5F93945060B7A8D5BA5BFDA76085E4BA61A44D95B392F0D1",
        ),
        (
            23,
            "DEBD26CF8E08A5B2D164ED1A2FB1CA83283E5246299B64E1314DF9FEC8123E4DCC55E543037DE6539E511CE0C7D9CCEB",
            "C48FC82ED86CD6902FE8A3302D4C1F2967F5FDC1FBB9E9CF47834636F1733A1EA46C41AAC4C42C4CA16763336384A922",
        ),
        (
            24,
            "92696F83EE49FE36C522AC39428EB84B54D7DC246291592B1BB32F4A1E6F0835DD1BB9C24A90C74391FE893041F9C170",
            "11100B66FFF8AD121D91F7AFAE4FC96F1FB1DFA827146FAD68B95E72FBA13CA513A8E011F7E1763E72E6E8BBB6EFCC7D",
        ),
    ];

    let total_migrations: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(&mut **tx)
        .await?;

    if total_migrations <= fixups.len() as i64 {
        for (version, crlf_hex, lf_hex) in fixups {
            let crlf_bytes = hex::decode(crlf_hex).expect("bad crlf hex");
            let lf_bytes = hex::decode(lf_hex).expect("bad lf hex");
            sqlx::query(
                "UPDATE _sqlx_migrations SET checksum = $1 WHERE version = $2 AND checksum = $3",
            )
            .bind(lf_bytes)
            .bind(version)
            .bind(crlf_bytes)
            .execute(&mut **tx)
            .await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod fork_migration_tests {
    use super::{Migration, prepare_existing_database, prepare_migration_history, sqlx_migration};
    use crate::test_db::memory_pool;
    use sqlx::SqlitePool;
    use sqlx::migrate::Migrator;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

    const LEGACY_NPC: &str = include_str!("../migrations/100036_npc_state.sql");
    const LEGACY_CARD: &str = include_str!("../migrations/100037_card_game_mode.sql");

    fn migrator(migrations: Vec<Migration>) -> Migrator {
        Migrator {
            migrations: migrations.into(),
            ..Migrator::DEFAULT
        }
    }

    fn current_migrations() -> Vec<Migration> {
        crate::migrations()
            .into_iter()
            .map(|migration| {
                sqlx_migration(migration.version, migration.description, migration.sql)
            })
            .collect()
    }

    async fn apply_old_fork_migrations(pool: &SqlitePool, has_cards: bool) {
        let mut migrations: Vec<_> = current_migrations()
            .into_iter()
            .take_while(|migration| migration.version < 36)
            .collect();
        migrations.push(sqlx_migration(36, "npc_state", LEGACY_NPC));
        if has_cards {
            migrations.push(sqlx_migration(37, "card_game_mode", LEGACY_CARD));
        }
        migrator(migrations).run(pool).await.unwrap();
    }

    // The upgrade must still work when the old app stopped after applying only its NPC migration.
    #[tokio::test]
    async fn upgrades_old_fork_histories_without_losing_npc_or_card_data() {
        for has_cards in [false, true] {
            let dir =
                std::env::temp_dir().join(format!("aventura-upgrade-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&dir).unwrap();
            let path = dir.join("aventura.db");
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(&path)
                        .create_if_missing(true),
                )
                .await
                .unwrap();
            apply_old_fork_migrations(&pool, has_cards).await;
            let npc_state = r#"{"goal":"Find the lost deck"}"#;
            let delta = r#"{"previousState":{"characters":[{"id":"npc","npcState":{"goal":"Hide the deck"}}]}}"#;
            let card_state = r#"{"phase":"draw"}"#;
            let card_ruling = r#"{"text":"Draw one card"}"#;
            sqlx::query("INSERT INTO stories (id, title, created_at, updated_at, mode) VALUES ('story', 'Story', 0, 0, 'card-game')")
                .execute(&pool).await.unwrap();
            sqlx::query("INSERT INTO characters (id, story_id, name, npc_state) VALUES ('npc', 'story', 'NPC', ?)")
                .bind(npc_state).execute(&pool).await.unwrap();
            sqlx::query("INSERT INTO story_entries (id, story_id, type, content, position, created_at, world_state_delta) VALUES ('entry', 'story', 'narration', '', 0, 0, ?)")
                .bind(delta).execute(&pool).await.unwrap();
            if has_cards {
                sqlx::query("UPDATE story_entries SET card_game_state = ?, card_ruling = ? WHERE id = 'entry'")
                    .bind(card_state).bind(card_ruling).execute(&pool).await.unwrap();
            }

            prepare_existing_database(&path).await.unwrap();
            prepare_existing_database(&path).await.unwrap();
            let merged = migrator(current_migrations());
            merged.run(&pool).await.unwrap();
            prepare_existing_database(&path).await.unwrap();
            merged.run(&pool).await.unwrap();

            let stored_npc: String =
                sqlx::query_scalar("SELECT npc_state FROM characters WHERE id = 'npc'")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            assert_eq!(stored_npc, npc_state);
            let prior_goal: String = sqlx::query_scalar("SELECT json_extract(before, '$.npcState.goal') FROM world_state_changes WHERE entity_id = 'npc'")
                .fetch_one(&pool).await.unwrap();
            assert_eq!(prior_goal, "Hide the deck");
            let stored_cards: (Option<String>, Option<String>) = sqlx::query_as(
                "SELECT card_game_state, card_ruling FROM story_entries WHERE id = 'entry'",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(
                stored_cards,
                (
                    has_cards.then(|| card_state.into()),
                    has_cards.then(|| card_ruling.into())
                )
            );
            let mode: String = sqlx::query_scalar("SELECT mode FROM stories WHERE id = 'story'")
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(mode, "card-game");

            let versions: Vec<i64> =
                sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
                    .fetch_all(&pool)
                    .await
                    .unwrap();
            for version in [36, 37, 100036, 100037] {
                assert!(versions.contains(&version), "missing migration {version}");
            }

            pool.close().await;
            std::fs::remove_dir_all(dir).unwrap();
        }
    }

    #[tokio::test]
    async fn fresh_and_upstream_databases_apply_the_fork_schema() {
        for from_upstream in [false, true] {
            let pool = memory_pool().await;
            if from_upstream {
                let upstream = current_migrations()
                    .into_iter()
                    .take_while(|migration| migration.version < 100000)
                    .collect();
                migrator(upstream).run(&pool).await.unwrap();
            }
            prepare_migration_history(&mut pool.acquire().await.unwrap())
                .await
                .unwrap();
            migrator(current_migrations()).run(&pool).await.unwrap();
            let fields: i64 = sqlx::query_scalar(
                "SELECT
                    (SELECT COUNT(*) FROM pragma_table_info('characters') WHERE name = 'npc_state') +
                    (SELECT COUNT(*) FROM pragma_table_info('story_entries') WHERE name IN ('card_game_state', 'card_ruling'))",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(fields, 3);
        }
    }

    #[tokio::test]
    async fn rejects_mixed_history_without_moving_any_migration_rows() {
        let pool = memory_pool().await;
        apply_old_fork_migrations(&pool, true).await;
        let upstream_37 = current_migrations()
            .into_iter()
            .find(|migration| migration.version == 37)
            .unwrap();
        sqlx::query("UPDATE _sqlx_migrations SET checksum = ? WHERE version = 37")
            .bind(upstream_37.checksum.as_ref())
            .execute(&pool)
            .await
            .unwrap();

        let read_history = || {
            sqlx::query_as::<_, (i64, Vec<u8>)>(
                "SELECT version, checksum FROM _sqlx_migrations ORDER BY version",
            )
            .fetch_all(&pool)
        };
        let before = read_history().await.unwrap();
        let result = prepare_migration_history(&mut pool.acquire().await.unwrap()).await;
        assert!(result.is_err());
        assert_eq!(read_history().await.unwrap(), before);
    }
}
