import { useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ChevronDown, HelpCircle } from "lucide-react";

import Container from "../components/ui/Container";
import CTA from "../components/CTA";
import { FAQS } from "../seo/siteContent";

const faqs = FAQS;

function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-950 pt-14 pb-24 lg:pt-16 lg:pb-28">
        <div className="pointer-events-none absolute inset-0 bg-grid" />
        <div className="pointer-events-none absolute -top-32 left-[10%] h-[420px] w-[420px] rounded-full bg-navy-600/30 blur-[110px]" />
        <div className="pointer-events-none absolute top-24 right-[6%] h-[380px] w-[380px] rounded-full bg-gold-500/10 blur-[110px]" />

        <Container className="relative">
          <div className="mx-auto max-w-2xl text-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-white/70"
            >
              <HelpCircle size={14} className="text-gold-400" />
              Resources
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="mt-6 text-[2.2rem] font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl"
            >
              Frequently Asked <span className="text-gradient-gold">Questions</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="mx-auto mt-6 max-w-xl text-lg leading-8 text-white/60"
            >
              Everything you need to know before getting started. Can't find
              your answer?{" "}
              <a href="/contact" className="font-semibold text-gold-400 hover:text-gold-300">
                Talk to us directly.
              </a>
            </motion.p>
          </div>
        </Container>
      </section>

      {/* FAQ list */}
      <section className="bg-surface py-24 lg:py-28">
        <Container>
          <div className="mx-auto max-w-3xl space-y-3">
            {faqs.map((faq, i) => {
              const isOpen = openIndex === i;

              return (
                <motion.div
                  key={faq.question}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: i * 0.03 }}
                  className="overflow-hidden rounded-2xl border border-navy-950/5 bg-white shadow-[0_2px_12px_-8px_rgba(11,46,109,0.08)]"
                >
                  <button
                    onClick={() => setOpenIndex(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                    aria-expanded={isOpen}
                  >
                    <span className="font-semibold text-navy-950">{faq.question}</span>
                    <ChevronDown
                      size={18}
                      className={`flex-none text-navy-700 transition-transform duration-300 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* The answer is always in the page (so search engines read every answer); closed ones are collapsed. */}
                  <motion.div
                    initial={false}
                    animate={{ height: isOpen ? "auto" : 0, opacity: isOpen ? 1 : 0 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                    aria-hidden={!isOpen}
                  >
                    <p className="px-6 pb-5 text-sm leading-7 text-slate-500">
                      {faq.answer}
                    </p>
                  </motion.div>
                </motion.div>
              );
            })}
          </div>

          <p className="mx-auto mt-10 max-w-3xl text-center text-sm text-slate-500">
            Can't find your answer? Browse our{" "}
            <Link to="/services" className="font-semibold text-navy-700 underline-offset-4 hover:text-gold-600 hover:underline">
              services
            </Link>{" "}
            or{" "}
            <Link to="/contact" className="font-semibold text-navy-700 underline-offset-4 hover:text-gold-600 hover:underline">
              contact us
            </Link>
            .
          </p>
        </Container>
      </section>

      {/* Final CTA */}
      <CTA />
    </>
  );
}

export default FAQ;