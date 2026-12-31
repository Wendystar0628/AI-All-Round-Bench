/* Compile a linear multiport in the original nodal basis. A temperature
 * update or a new binding ends its lifetime. Current probes use RESask,
 * which derives the branch current from the solved port voltages. */
typedef struct {
    double *matrix, *terms;
    int *offset;
} Admittance;

int RESunsetup(GENmodel *model, CKTcircuit *ckt)
{
    NG_IGNORE(ckt);
    RESmodel *m = (RESmodel *)model;
    Admittance *y = m->stamps;
    if (y) {
        FREE(y->matrix);
        FREE(y->terms);
        FREE(y->offset);
        FREE(m->stamps);
    }
    return OK;
}

/* Two passes over the topology. Count entries at each CSC address, then
 * assemble their conductances in the same order as the device equations. */
static Admittance *compile_network(RESmodel *head, KLUmatrix *matrix)
{
    int n = matrix->KLUmatrixNZ;
    double *a = matrix->KLUmatrixAx;
    Admittance *y = TMALLOC(Admittance, 1);
    y->matrix = TMALLOC(double, n);
    y->offset = TMALLOC(int, n+1);
    int *next = TMALLOC(int, n);
    for (int pass = 0; pass < 2; ++pass) {
        for (RESmodel *m = head; m; m = RESnextModel(m)) {
            for (RESinstance *r = RESinstances(m); r; r = RESnextInstance(r)) {
                double *slot[] = {r->RESposPosPtr, r->RESnegNegPtr, r->RESposNegPtr, r->RESnegPosPtr};
                int pos = r->RESposNode, neg = r->RESnegNode;
                int live[] = {pos, neg, pos && neg, pos && neg};
                for (int k = 0; k < 4; ++k) {
                    if (!live[k]) continue;  /* ground has no equation */
                    int i = slot[k] - a;
                    if (pass == 0) {
                        ++y->offset[i+1];
                    } else {
                        double g = k < 2 ? r->RESconduct : -r->RESconduct;
                        y->terms[next[i]++] = g;
                        y->matrix[i] += g;
                    }
                }
            }
        }
        if (!pass) {
            for (int i = 0; i < n; ++i) {
                next[i] = y->offset[i];
                y->offset[i+1] += y->offset[i];
            }
            y->terms = TMALLOC(double, y->offset[n]);
        }
    }
    FREE(next);
    return y;
}

static int transient_load(RESmodel *head, KLUmatrix *matrix)
{
    if (!head->stamps) head->stamps = compile_network(head, matrix);
    const Admittance *y = head->stamps;
    double *a = matrix->KLUmatrixAx;
    for (unsigned i = 0; i < matrix->KLUmatrixNZ; ++i) {
        if (a[i] == 0) {
            a[i] = y->matrix[i];
        } else {
            /* At the interface to a dynamic device the order of floating
             * point sums matters. Preserve it even for small shunts. */
            double v = a[i];
            for (int j = y->offset[i]; j < y->offset[i+1]; ++j) v += y->terms[j];
            a[i] = v;
        }
    }
    return OK;
}
