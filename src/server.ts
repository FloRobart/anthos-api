import app from './app';
import { Database } from './core/models/Database.model';
import AppConfig from './config/AppConfig';
import { registerGracefulShutdown } from './core/utils/graceful_shutdown';
import { createHttpServer } from './core/utils/http_server';
import { isStreamSigningKeyStrong } from './core/utils/stream_token';
import { prepareStorage } from './core/utils/track_storage';
import * as logger from './core/utils/logger';



(async () => {
    /*=====================*/
    /* Stream signing key */
    /*=====================*/
    /* Whoever guesses the key can read the music files of every user: the server never starts with a weak one */
    if (!isStreamSigningKeyStrong(AppConfig.stream_signing_key)) {
        logger.error("STREAM_SIGNING_KEY must hold at least 32 characters (example: openssl rand -base64 48)");
        process.exit(1);
    }


    /*========================*/
    /* Connection to Database */
    /*========================*/
    const database = new Database(AppConfig.db_uri, {
        statementTimeout: AppConfig.db_statement_timeout,
        connectionTimeout: AppConfig.db_connection_timeout,
        idleTimeout: AppConfig.db_idle_timeout,
    });

    try {
        await database.connect();
        logger.success("Connected to database successfully");
    } catch (error) {
        logger.error(error);
        process.exit(1);
    }


    /*=========================*/
    /* Storage of music files */
    /*=========================*/
    try {
        await prepareStorage();
        logger.success("Storage of the music files ready at :", AppConfig.storage_path);
    } catch (error) {
        logger.error("FAILED PREPARING THE STORAGE OF THE MUSIC FILES\n");
        logger.error(error);
        process.exit(1);
    }


    /*==================*/
    /* Server listening */
    /*==================*/
    const server = createHttpServer(app);

    server.listen(AppConfig.app_port, AppConfig.host_name, () => {
        logger.success("Server running at PORT :", AppConfig.app_port, "!");
        logger.success("Server running at URL :", AppConfig.base_url, "!");
        logger.success("Server documentation running at URL :", AppConfig.base_url + "/api-docs", "!");
    });

    server.on("error", (error: Error) => {
        logger.error("FAILED STARTING SERVER\n");
        logger.error(error);
        process.exit(1);
    });


    /*==========*/
    /* Shutdown */
    /*==========*/
    registerGracefulShutdown(server, database);
})();
