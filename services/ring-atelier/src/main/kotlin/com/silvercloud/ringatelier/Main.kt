package com.silvercloud.ringatelier

import com.silvercloud.ringatelier.production.ProductionScheduler
import com.silvercloud.ringatelier.production.seedMaisonCommissions
import com.silvercloud.ringatelier.http.RingAtelierApi

fun main(args: Array<String>) {
    val host = System.getenv("HOST") ?: "0.0.0.0"
    val port = (System.getenv("PORT") ?: "8096").toIntOrNull()
        ?: throw IllegalArgumentException("PORT must be an integer")
    val scheduler = ProductionScheduler()
    if (System.getenv("RING_ATELIER_SEED") != "false") {
        scheduler.seedMaisonCommissions()
    }
    val api = RingAtelierApi(scheduler)
    val server = api.start(host, port)
    println("Silver Cloud Ring Atelier service listening on http://$host:${server.address.port}")
    Runtime.getRuntime().addShutdownHook(Thread {
        server.stop(1)
    })
}
