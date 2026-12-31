"""Build the two KJ ngspice entry points from the same 45.2 source tree.

Run from Linux with a clean output directory. No changes to the host
installation, the input archive or the active runtime.
"""
from pathlib import Path
import argparse
import hashlib
import subprocess
import tarfile

# Ubuntu pool/universe/n/ngspice/ngspice_45.2+ds.orig.tar.gz
SOURCE = '9d01649f943d360e61845d2ab7db7caed4a60fa853e78cc3e2cd24fac546dae0'


def source_tree(archive, dest):
    with archive.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=SOURCE:
            raise ValueError('Expected ngspice 45.2+ds original sources')
    dest.mkdir()
    with tarfile.open(archive) as tar:
        tar.extractall(dest, filter='data')
    root, = dest.iterdir()
    return root


def replace(path, before, after, count=1):
    text = path.read_text()
    if text.count(before) != count:
        raise ValueError(f'Expected {count} matches in {path}')
    path.write_text(text.replace(before, after))


def numerical_pivoting(src):
    # A refactor can reuse the symbolic pattern. Its row permutation is only
    # valid while |pivot| >= tol * max |column| in the current Schur complement.
    # KLU has already computed these quotients as the multipliers in L.
    # Bound each one in-place, in both scaled and unscaled real kernels.
    header = src/'include/ngspice/klu.h'
    replace(header, '#define KLU_OK 0', '''#define KLU_OK 0
#define KLU_REPIVOT (3) /* new row permutation required, not a singular matrix */''')
    klu = src/'maths/KLU'
    divide = '                        DIV (Lx [p], X [i], ukk) ;'
    replace(klu/'klu_refactor.c', divide, divide+'''
#ifndef COMPLEX
                        if (!(fabs (Lx [p]) * Common->tol <= 1.0))
                        {
                            Common->status = KLU_REPIVOT ;
                            return (FALSE) ;
                        }
#endif''', 2)
    # The same assembled A and b, in the same Newton iteration. No solution
    # has been computed yet. The diagonal conductance is already stamped.
    start = '        ret = klu_refactor (Matrix->SMPkluMatrix->KLUmatrixAp,'
    target = klu/'klusmp.c'
    text = target.read_text()
    begin = text.index(start, text.index('\nSMPluFac ('))
    end = text.index('        if (ret == 0)', begin)
    call = text[begin:end]
    replace(target, call, call+'''        if (!ret && Matrix->SMPkluMatrix->KLUmatrixCommon->status == KLU_REPIVOT)
        {
            Matrix->SMPkluMatrix->KLUloadDiagGmin = 0 ;
            return SMPreorder (Matrix, PivTol, Matrix->SMPkluMatrix->KLUmatrixCommon->tol, Gmin) ;
        }
''')
    # External synchronization owns a hard end time. Do not manufacture a
    # final step of 1.1*delmin between the last PWM breakpoint and .tran stop.
    target = src/'sharedspice.c'
    replace(target, '*pcktdelta = finalt - *pckttime - 1.1 * delmin;',
            '*pcktdelta = finalt - *pckttime;')
    replace(target, '''            if (*pckttime + *pcktdelta > finalt) {
                double newdelta;

                newdelta = finalt - *pckttime - 1.1 * delmin;
                if (newdelta <= 0.0)
                    newdelta = finalt - *pckttime;
                *pcktdelta = newdelta;
            }''', '''            if (*pckttime + *pcktdelta > finalt)
                *pcktdelta = finalt - *pckttime;''')


def panels(src):
    """Pack L after pivoting. Triangular solves still see the original sparse L and U."""
    klu = src/'maths/KLU'
    (klu/'panel.h').write_bytes(Path(__file__).with_name('panel.h').read_bytes())
    replace(klu/'Makefile.am', 'AM_CFLAGS = $(STATIC)', 'AM_CFLAGS = $(STATIC) -march=x86-64-v3')
    pivot = klu/'klu_kernel.c'
    refactor = klu/'klu_refactor.c'
    for path in (pivot, refactor):
        include = '#include "klu_internal.h"'
        mode = '#define KJ_PIVOT\n' if path == pivot else ''
        replace(path, include, include+'\n'+mode+'#include "panel.h"')
        index, value, length, indent, count = (
            ('jnew','xj','len',8,1) if path == pivot else ('j','ujk','llen',24,2))
        lookup = ' '*indent+f'GET_POINTER (LU, Lip, Llen, Li, Lx, {index}, {length}) ;'
        replace(path, lookup, f'''#ifndef COMPLEX
        if ({value} == 0) continue;
        if (panels[{index}].length) {{
            subtract_column(panels + {index}, X, {value});
            continue;
        }}
#endif
'''+lookup, count)
    # Refactor's X already uses pivot order. A fresh factorization scatters
    # through the last permutation only for locality, never for pivot choice.
    for name,count in [('i',8),('j',3),('last_row_index',5),('Li [p]',3)]:
        replace(pivot,'X ['+name+']','X [KJ_ROW('+name+')]',count)
    replace(pivot,'    firstrow = 0 ;','''#ifndef COMPLEX
    if (!prepare_panels(n)) { Common->status = KLU_OUT_OF_MEMORY; return lusize; }
    X = scratch;
#endif
    firstrow = 0 ;''')
    marker = '        *lnz += Llen [k] + 1 ;'
    replace(pivot,marker,'''#ifndef COMPLEX
        {
            int *indices, count;
            double *values;
            GET_POINTER(LU, Lip, Llen, indices, values, k, count);
            pack_column(k, indices, values, count);
        }
#endif
'''+marker)
    replace(pivot,'    return (newlusize) ;','''#ifndef COMPLEX
    for (int h = 0; h < n; ++h) layout[P[h]] = h;
#endif
    return (newlusize) ;''')
    marker = '                Lip  = Numeric->Lip  + k1 ;'
    replace(refactor,marker,'''#ifndef COMPLEX
                if (!prepare_panels(n)) { Common->status = KLU_OUT_OF_MEMORY; return FALSE; }
                X = scratch;
#endif
'''+marker,2)
    marker = '                        CLEAR (X [i]) ;\n                    }'
    replace(refactor,marker,marker+'''
#ifndef COMPLEX
                    pack_column(k, Li, Lx, llen);
#endif''',2)


    # Partial refactorization of the real scaled network. History belongs
    # to one numeric factor. A fresh pivot order starts without history.
    factor = klu/'klu_factor.c'
    marker = '    Numeric->Work = KLU_malloc (Numeric->worksize, 1, Common) ;'
    replace(factor,marker,'''#ifndef COMPLEX
    size_t history = KLU_mult_size_t((size_t)Ap[n] + 1, sizeof(double), &ok);
    Numeric->worksize = KLU_add_size_t(Numeric->worksize, history, &ok);
#endif
'''+marker)
    marker = '    factor2 (Ap, Ai, (Entry *) Ax, Symbolic, Numeric, Common) ;'
    replace(factor,marker,'''#ifndef COMPLEX
    ((double *)Numeric->Work)[Numeric->worksize / sizeof(double) - 1] = 0;
#endif
'''+marker)
    marker = '    poff = 0 ;'
    replace(refactor,marker,marker+'''
#ifndef COMPLEX
    double *valid = (double *)Numeric->Work + Numeric->worksize / sizeof(double) - 1;
    double *previous = valid - Ap[n];
    int reuse = *valid == Common->tol && *valid > 0;
    *valid = 0; /* no partial factor may be reused after an error */
    int *active = Numeric->Iwork;
#endif''')
    def scaled(old, new):
        start = refactor.read_text().index('/* scaling */')
        data = refactor.read_text()[start:]
        if data.count(old) != 1: raise ValueError(old)
        replace(refactor,data,data.replace(old,new))
    marker = '                    oldcol = Q [k+k1] ;'
    scaled(marker,'''#ifndef COMPLEX
                    int changed = !reuse;
#endif
'''+marker)
    marker = '                            SCALE_DIV_ASSIGN (X [newrow], Az [p], Rs [oldrow]) ;'
    scaled(marker,marker+'''
#ifndef COMPLEX
                            if (reuse && X[newrow] != previous[p]) changed = 1;
                            previous[p] = X[newrow];
#endif''')
    marker = '                    for (up = 0 ; up < ulen ; up++)'
    scaled(marker,'''#ifndef COMPLEX
                    /* Left-looking LU. An unchanged input column can only be
                     * affected by previous active columns with nonzero U. */
                    for (int a = 0; !changed && a < ulen; ++a)
                        changed = active[Ui[a]] && Ux[a] != 0;
                    active[k] = changed;
                    if (!changed) {
                        for (p = Ap[oldcol]; p < pend; ++p)
                            if (Pinv[Ai[p]] >= k1) X[Pinv[Ai[p]] - k1] = 0;
                        GET_POINTER(LU, Lip, Llen, Li, Lx, k, llen);
                        pack_column(k, Li, Lx, llen);
                        continue;
                    }
#endif
'''+marker)
    marker = '    return (TRUE) ;'
    replace(refactor,marker,'''#ifndef COMPLEX
    if (scale > 0) *valid = Common->tol;
#endif
'''+marker)


def devices(src):
    res = src/'spicelib/devices/res'
    (res/'stamps.h').write_bytes(Path(__file__).with_name('stamps.h').read_bytes())
    replace(res/'resdefs.h','    double REStnom;', '''    void *stamps;

    double REStnom;''')
    replace(res/'resext.h','extern int RESload(','''extern int RESunsetup(GENmodel*,CKTcircuit*);
extern int RESload(''')
    replace(res/'resinit.c','.DEVunsetup = NULL,','.DEVunsetup = RESunsetup,')
    replace(res/'resload.c','int\nRESload(','''#include "stamps.h"

int
RESload(''')
    marker = '    RESmodel *model = (RESmodel *)inModel;\n\n    /*  loop'
    replace(res/'resload.c',marker,'''    RESmodel *model = (RESmodel *)inModel;
    if ((ckt->CKTmode & MODETRAN) && ckt->CKTmatrix->CKTkluMODE)
        return transient_load(model, ckt->CKTmatrix->SMPkluMatrix);

    /*  loop''')
    replace(res/'restemp.c','    RESinstance *here;', '''    RESinstance *here;
    RESunsetup(inModel, ckt);''')

    # Value and symbolic derivatives share subtrees. Only reuse within one
    # IFeval call, when all variables, time, temperature and gmin are fixed.
    tree = src/'include/ngspice/inpptree.h'
    replace(tree,'    int usecnt;', '''    int usecnt;
    unsigned long evaluation;
    double cached;''')
    ev = src/'spicelib/parser/ifeval.c'
    replace(ev,'static int PTeval(', 'static unsigned long evaluation;\nstatic int PTeval(')
    replace(ev,'    int i, err;', '''    int i, err;
    PTfudge_factor = gmin * 1.0e-20;
    ++evaluation;''')
    first = 'static int\nPTeval(INPparseNode * tree, double gmin, double *res, double *vals)'
    text = ev.read_text()
    begin = text.index(first)
    end = text.index('    case PT_FUNCTION:',begin)
    replace(ev,text[begin:end],'''static int calculate(INPparseNode*, double, double*, double*);

static inline int
PTeval(INPparseNode *tree, double gmin, double *res, double *vals)
{
    if (tree->type == PT_CONSTANT) { *res = tree->constant; return OK; }
    if (tree->type == PT_VAR) { *res = vals[tree->valueIndex]; return OK; }
    if (tree->usecnt < 2) return calculate(tree, gmin, res, vals);
    if (tree->evaluation == evaluation) { *res = tree->cached; return OK; }
    int err = calculate(tree, gmin, res, vals);
    if (err == OK) {
        tree->evaluation = evaluation;
        tree->cached = *res;
    }
    return err;
}

static int
calculate(INPparseNode *tree, double gmin, double *res, double *vals)
{
    double r1, r2;
    int err;
    switch (tree->type) {
''')
    binary = '*res = PTbinary(tree -> function) (r1, r2);'
    replace(ev,'            '+binary,'''            if (tree->funcnum == PTF_MAX) *res = r1 > r2 ? r1 : r2;
            else if (tree->funcnum == PTF_MIN) *res = r1 > r2 ? r2 : r1;
            else '''+binary)
    replace(ev,'            if(tree->data == NULL)', '''            if (tree->funcnum == PTF_GT0) *res = r1 > 0;
            else if (tree->funcnum == PTF_LT0) *res = r1 < 0;
            else if (tree->funcnum == PTF_UMINUS) *res = -r1;
            else if (tree->data == NULL)''')
    replace(ev,'\t'+binary,'''        switch (tree->type) {
        case PT_PLUS: *res = r1 + r2; break;
        case PT_MINUS: *res = r1 - r2; break;
        case PT_TIMES: *res = r1 * r2; break;
        default: '''+binary+'''
        }''')


def build(source, out, tools, jobs):
    root = source_tree(source,out/'source')
    numerical_pivoting(root/'src')
    panels(root/'src')
    devices(root/'src')
    def run(cwd,*args):
        subprocess.run(args,cwd=cwd,check=True)
    run(root,'sh','autogen.sh')
    for name,config,binary,dest in [
        ('shared',['--with-ngshared'],'src/.libs/libngspice.so','libngspice.so.0'),
        ('batch',['--without-x','--with-readline=no','--with-fftw3=no'],'src/ngspice','ngspice')]:
        folder = out/name
        folder.mkdir()
        run(folder,root/'configure','--enable-klu','--disable-openmp','--prefix=/usr',
            'CFLAGS=-O3 -ffp-contract=off',*config)
        run(folder,'make',f'-j{jobs}')
        run(folder,'strip','-o',out/dest,folder/binary)
    run(out,'g++','-std=c++17','-O3','-ffp-contract=off','-fPIC','-shared','-I',root/'src/include',
        tools/'bridge.cpp','-L.', '-l:libngspice.so.0','-o','bridge.so')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path)
    p.add_argument('out',type=Path)
    p.add_argument('--jobs',type=int,default=6)
    args=p.parse_args()
    args.out.mkdir(exist_ok=True)
    tools=Path(__file__).resolve().parents[4]/'statements/电子系统综合设计/kit/tools'
    build(args.source.resolve(),args.out.resolve(),tools,args.jobs)
